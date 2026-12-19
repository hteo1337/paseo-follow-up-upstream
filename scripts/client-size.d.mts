/** Types for scripts/client-size.mjs, for tests that import it. */
export type Size = { raw: number; gzip: number };
export type Reason = { name: string; raw?: number; gzip?: number; reason?: string; error?: string };
export const GROWTH_ALLOWANCE: Size;
export const CAP_HEADROOM: Size;
export const REASONS_DIR: string;
export function paseoCompile(code: string, root: string, externals: string[]): Promise<string>;
export function sizeOf(code: string): Size;
export function compiledClient(root: string): Promise<string>;
export function compiledClientAt(root: string, commit: string): Promise<string>;
export function baseSizeAt(root: string, commit: string): Promise<{ size: Size; broken?: undefined } | { broken: string; size?: undefined }>;
export function clientBuildError(dir: string): Promise<string | null>;
export function growthBase(o: { env?: Record<string, string | undefined>; root: string }): { base: string | null; from: string; error?: string } | null;
export function parseReason(name: string, text: string): { raw: number; gzip: number; reason: string; error?: undefined } | { error: string; raw?: undefined; gzip?: undefined; reason?: undefined };
export function addedReasons(root: string, base: string): Reason[];
export function judgeClientSize(o: { head: Size; base?: Size | null; baseBroken?: string | null; cap: Size; allowance?: Size; reasons?: Reason[] }): { ok: boolean; lines: string[]; growth?: Size };
