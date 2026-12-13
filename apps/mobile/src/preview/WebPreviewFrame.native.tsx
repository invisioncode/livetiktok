import type { ReactNode } from "react";

/**
 * Native Android/iOS builds NEVER render any web preview chrome or phone frame.
 */
export function WebPreviewFrame(props: { children: ReactNode }) {
  return <>{props.children}</>;
}
