declare function require(moduleName: string): any;
declare class Buffer {
  constructor(...args: any[]);
  static from(...args: any[]): Buffer;
  static concat(list: any[]): Buffer;
  static isBuffer(value: any): boolean;
  toString(encoding?: string): string;
}
declare const process: { exit(code?: number): never };
