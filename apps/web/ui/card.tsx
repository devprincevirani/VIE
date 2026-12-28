import Link from "next/link";

/** A white area on the page. */
export function Card({ className = "p-5", ...props }: React.ComponentProps<"div">) {
  return <div {...props} className={`rounded-panel bg-card ${className}`} />;
}

/** A card with a photo on top. The whole card is one link. */
export function PhotoCard({
  href,
  photo,
  title,
  detail,
}: {
  href: string;
  photo: React.ReactNode;
  title: string;
  detail: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group block h-full overflow-hidden rounded-panel bg-card transition-[translate,box-shadow] duration-200 hover:-translate-y-0.75 hover:shadow-lift"
    >
      <span className="flex aspect-4/3 items-center justify-center overflow-hidden bg-idle-band text-center text-small text-idle-ink *:[img]:size-full *:[img]:object-cover *:[img]:transition-[scale] *:[img]:duration-300 *:[img]:group-hover:scale-103">
        {photo}
      </span>
      <span className="block px-3.5 pt-3 pb-3.5">
        <span className="block text-lead font-semibold">{title}</span>{" "}
        <span className="block text-small text-ink-soft wrap-anywhere">{detail}</span>
      </span>
    </Link>
  );
}

/** Photo cards next to each other, as many as fit. */
export const PHOTO_GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,15.5rem),1fr))] sm:gap-4";
