"use client";

import { Fragment } from "react";
import { Page, PageTitle } from "../ui/page";
import type { Screen } from "./define-page";
import { findScreen } from "./screens";

/** Shows a page file. It gets only the address, because a page file has functions in it. */
export function ScreenAt({ path }: { path: string }) {
  const screen = findScreen(path);
  return screen ? <ScreenView screen={screen} /> : null;
}

export function ScreenView({ screen }: { screen: Screen }) {
  return (
    <Page>
      {!screen.ownTitle && (
        <PageTitle title={screen.title} intro={screen.intro}>
          {screen.actions}
        </PageTitle>
      )}
      <div className="grid grid-cols-1 gap-5">
        {screen.blocks.map((block, index) => (
          // The blocks of a page never change places.
          <Fragment key={index}>{block}</Fragment>
        ))}
      </div>
    </Page>
  );
}
