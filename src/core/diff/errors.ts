// Built with Antigravity IDE
export type DiffParseErrorCode = "TOO_MANY_FILES";

export class DiffParseError extends Error {
  readonly code: DiffParseErrorCode;

  constructor(code: DiffParseErrorCode, message: string) {
    super(message);
    this.name = "DiffParseError";
    this.code = code;
  }
}
