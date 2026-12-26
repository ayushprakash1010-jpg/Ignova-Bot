export interface PromptVersion {
  version: string;
  render: (vars: any) => string;
}

export interface PromptTemplate {
  key: string;
  description: string;
  /** Version used until an admin picks another one. */
  activeVersion: string;
  versions: PromptVersion[];
}
