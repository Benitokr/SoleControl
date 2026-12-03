declare module 'bwip-js' {
  export interface RenderOptions {
    bcid: string;
    text: string;
    scale?: number;
    height?: number;
    includetext?: boolean;
    textxalign?: string;
    textsize?: number;
    backgroundcolor?: string;
    paddingwidth?: number;
    paddingheight?: number;
  }
  export function toBuffer(options: RenderOptions): Promise<Buffer>;
}
