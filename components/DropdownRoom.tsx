"use client";

import { useEffect } from "react";

/** Dropdown lists always open downward (see globals.css), so scroll a little when there's no room below for the list. */
export function DropdownRoom() {
  useEffect(() => {
    if (!CSS.supports("appearance", "base-select")) return; // the browser's own list finds its own place
    const makeRoom = (e: Event) => {
      // The distance kept free under the field is its scroll-margin-bottom.
      // Once the list is open, keyboard events come from the option inside it.
      const select = e.target instanceof Element ? e.target.closest("select") : null;
      if (select?.matches(":open")) select.scrollIntoView({ block: "nearest" });
    };
    document.addEventListener("click", makeRoom);
    document.addEventListener("keyup", makeRoom);
    return () => {
      document.removeEventListener("click", makeRoom);
      document.removeEventListener("keyup", makeRoom);
    };
  }, []);
  return null;
}
