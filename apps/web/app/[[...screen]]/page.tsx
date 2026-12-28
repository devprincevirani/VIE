import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScreenAt } from "../../kit/screen-view";
import { findScreen, SCREENS } from "../../kit/screens";

/** Every page file has its own address. Another address gives "not found". */
export const dynamicParams = false;

const pathOf = (parts: string[] = []) => `/${parts.join("/")}`;

export function generateStaticParams() {
  return SCREENS.map(({ path }) => ({ screen: path.split("/").filter(Boolean) }));
}

export async function generateMetadata({ params }: PageProps<"/[[...screen]]">): Promise<Metadata> {
  const screen = findScreen(pathOf((await params).screen));
  return screen ? { title: `${screen.title} | VIE`, description: screen.description } : {};
}

export default async function Page({ params }: PageProps<"/[[...screen]]">) {
  const path = pathOf((await params).screen);
  if (!findScreen(path)) notFound();
  return <ScreenAt path={path} />;
}
