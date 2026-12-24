import { type RefObject, useEffect, useRef } from "react";

type ListPanelRefs = { title: RefObject<HTMLHeadingElement | null>; list: RefObject<HTMLUListElement | null> };

/** On opening a panel that lists Incidents, the focus goes to its title or, on coming back from one of them, to its row. */
export function useListPanelFocus(returningTo: string | undefined): ListPanelRefs {
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = [...(list.current?.querySelectorAll<HTMLElement>("[data-incident]") ?? [])].find(({ dataset }) => dataset.incident === returningTo);
    row?.scrollIntoView({ block: "nearest" });
    (row ?? title.current)?.focus({ preventScroll: true });
    // Only on opening: from then on the focus is the visitor's.
  }, []);
  return { title, list };
}
