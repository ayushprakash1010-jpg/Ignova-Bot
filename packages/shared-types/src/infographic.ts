/** An infographic with fewer figures than this says less than a photo cover. */
export const MIN_INFOGRAPHIC_STATS = 2;

/** The text of an infographic. Every figure in it is in the draft's source. */
export interface InfographicContent {
  headline: string;
  stats: Array<{ value: string; label: string }>;
  points: Array<{ title: string; detail: string }>;
  takeaway: string;
  /** Publishers credited in the footer, e.g. "ET Manufacturing". */
  source: string;
}
