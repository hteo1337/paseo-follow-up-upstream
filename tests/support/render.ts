/**
 * The react-test-renderer setup the client tests share. Importing it registers the phone's native rules
 * (tests/support/native, invariant 51) before any client module loads, turns act's environment on, and loads the
 * renderer under them. Import it before the client modules a test loads with `await import(...)`.
 */
import { register } from "node:module";
import { createElement as ce } from "react";

register("./native/hooks.mjs", import.meta.url);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A rendered node (react-test-renderer's ReactTestInstance, typed loosely: the package ships no types). */
export type TestNode = {
  type: any; props: any; children: (TestNode | string)[]; parent: TestNode | null; instance: any;
  find(f: (n: TestNode) => boolean): TestNode; findAll(f: (n: TestNode) => boolean, o?: { deep?: boolean }): TestNode[];
  findByType(t: unknown): TestNode; findAllByType(t: unknown): TestNode[]; findByProps(p: object): TestNode; findAllByProps(p: object): TestNode[];
};
export type Rendered = { root: TestNode; update(el: unknown): void; unmount(): void; toJSON(): any; getInstance(): any };
export const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown, o?: unknown) => Rendered; act: (f: () => Promise<void> | void) => Promise<void> };

/** React's createElement without its prop types, for components whose props a test fills loosely. */
export const createElement = (type: unknown, props: unknown, ...kids: unknown[]) => ce(type as never, props as never, ...(kids as never[]));
/** Every colour one grey, every theme key the same colours: enough for a component to draw. */
export const colors = new Proxy({}, { get: () => "#888888" });
export const theme = new Proxy({ colors }, { get: (t, k) => (k in t ? t[k as keyof typeof t] : colors) }) as never;
