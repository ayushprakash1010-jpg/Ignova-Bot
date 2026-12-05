import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QdrantClient } from '@qdrant/js-client-rest';

@Injectable()
export class QdrantService implements OnModuleInit {
  private readonly logger = new Logger(QdrantService.name);
  private client: QdrantClient;
  public qdrantAvailable = false;
  public readonly articlesCollection: string;
  public readonly feedbackCollection = 'feedback_examples';

  constructor(private configService: ConfigService) {
    const url =
      this.configService.get<string>('QDRANT_URL') || 'http://localhost:6333';
    const apiKey = this.configService.get<string>('QDRANT_API_KEY');
    this.articlesCollection =
      this.configService.get<string>('QDRANT_COLLECTION') || 'ignova_articles';

    this.client = new QdrantClient({ url, apiKey });
  }

  async onModuleInit() {
    try {
      await this.client.getCollections();
      this.qdrantAvailable = true;

      await this.ensureCollection(this.articlesCollection, 3072);
      await this.ensureCollection(this.feedbackCollection, 3072);
      await this.ensurePayloadIndex(this.articlesCollection, 'articleId');

      this.logger.log(
        `Qdrant initialized successfully (collection: ${this.articlesCollection})`,
      );
    } catch (error: any) {
      this.qdrantAvailable = false;
      this.logger.warn(
        `Qdrant is unreachable. Graceful degradation active. Error: ${error.message}`,
      );
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.client.getCollections();
      this.qdrantAvailable = true;
      return true;
    } catch {
      this.qdrantAvailable = false;
      return false;
    }
  }

  private async ensureCollection(collectionName: string, size: number) {
    const collections = await this.client.getCollections();
    const exists = collections.collections.some(
      (c) => c.name === collectionName,
    );

    if (!exists) {
      await this.client.createCollection(collectionName, {
        vectors: {
          size,
          distance: 'Cosine',
        },
      });
      this.logger.log(`Created Qdrant collection: ${collectionName}`);
    }
  }

  private async ensurePayloadIndex(collectionName: string, fieldName: string) {
    try {
      await this.client.createPayloadIndex(collectionName, {
        field_name: fieldName,
        field_schema: 'keyword',
        wait: true,
      });
    } catch (error: any) {
      this.logger.debug(
        `Qdrant index check (${collectionName}.${fieldName}): ${error?.message || error}`,
      );
    }
  }

  async upsertPoint(
    collection: string,
    id: string,
    vector: number[],
    payload?: any,
  ) {
    if (!this.qdrantAvailable) {
      return;
    }

    try {
      await this.client.upsert(collection, {
        wait: true,
        points: [
          {
            id,
            vector,
            payload,
          },
        ],
      });
    } catch (error: any) {
      this.logger.error(
        `Error upserting point to Qdrant: ${error.message || error}`,
      );
    }
  }

  async search(
    collection: string,
    vector: number[],
    limit = 5,
    filter?: any,
  ): Promise<any[]> {
    if (!this.qdrantAvailable) {
      return [];
    }

    try {
      return await this.client.search(collection, {
        vector,
        limit,
        filter,
        with_payload: true,
      });
    } catch (error: any) {
      const detail =
        error?.data?.status?.error || error?.message || String(error);
      this.logger.error(`Error searching Qdrant: ${detail}`);
      return [];
    }
  }

  async searchArticles(
    articleId: string,
    limit = 5,
    scoreThreshold?: number,
  ): Promise<any[]> {
    if (!this.qdrantAvailable) return [];

    try {
      return await this.client.recommend(this.articlesCollection, {
        positive: [articleId],
        limit,
        score_threshold: scoreThreshold,
        with_payload: true,
      });
    } catch (error) {
      this.logger.error(
        `Error searching Qdrant for similar articles: ${error}`,
      );
      return [];
    }
  }
}
