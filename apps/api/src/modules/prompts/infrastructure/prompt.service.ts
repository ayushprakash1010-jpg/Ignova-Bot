import { Injectable, NotFoundException } from '@nestjs/common';
import { PROMPT_REGISTRY } from './prompt-registry';
import { PromptTemplate, PromptVersion } from './prompt.types';

@Injectable()
export class PromptService {
  // Choices made through the admin endpoint. They last until the next restart.
  private activeVersions: Record<string, string> = {};

  getActive(key: string): PromptVersion {
    const template = PROMPT_REGISTRY[key];
    if (!template) {
      throw new NotFoundException(`Prompt template ${key} not found`);
    }

    const activeVersion = this.activeVersions[key] ?? template.activeVersion;
    const version = template.versions.find((v) => v.version === activeVersion);

    if (!version) {
      throw new NotFoundException(
        `Active version ${activeVersion} for prompt ${key} not found`,
      );
    }

    return version;
  }

  render(template: PromptVersion, vars: any): string {
    return template.render(vars);
  }

  getAllVersions(key: string): PromptVersion[] {
    const template = PROMPT_REGISTRY[key];
    if (!template) {
      throw new NotFoundException(`Prompt template ${key} not found`);
    }
    return template.versions;
  }

  getAllTemplates(): PromptTemplate[] {
    return Object.values(PROMPT_REGISTRY);
  }

  setActive(key: string, version: string) {
    const template = PROMPT_REGISTRY[key];
    if (!template) {
      throw new NotFoundException(`Prompt template ${key} not found`);
    }
    const exists = template.versions.find((v) => v.version === version);
    if (!exists) {
      throw new NotFoundException(
        `Version ${version} for prompt ${key} not found`,
      );
    }
    this.activeVersions[key] = version;
  }
}
