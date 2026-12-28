import type { AiModel } from "@vie/contracts";
import { Icon, type IconName } from "../../ui/icon";

/**
 * Draws where a photo goes. The words of `whereThePhotoGoes` stand next to it, so it says nothing to
 * a screen reader, and it is gone where it does not fit, for example with very large text.
 */
export function PhotoPath({ ai }: { ai: AiModel }) {
  const staysHere = ai.ai === "local";
  return (
    <div aria-hidden="true" className="@container">
      <div className="hidden items-start gap-3 @min-[14rem]:flex">
        <Stop icon="photo" name="Your photo" />
        <div className="relative mt-6.5 min-w-4 flex-1 border-t-2 border-dashed border-edge">
          {/* It travels twice, less than 5 seconds in total, and then rests at the end. */}
          <span className="absolute -top-1.5 left-[calc(100%-0.625rem)] size-2.5 animate-travel rounded-full bg-signal" />
        </div>
        <Stop
          icon={staysHere ? "laptop" : "cloud"}
          name={staysHere ? "This computer" : ai.platform_name}
          color={staysHere ? "bg-ok-band text-ok-ink" : "bg-idle-band text-idle-ink"}
        />
      </div>
    </div>
  );
}

function Stop({
  icon,
  name,
  color = "bg-idle-band text-idle-ink",
}: {
  icon: IconName;
  name: string;
  color?: string;
}) {
  return (
    <div className="grid max-w-[42%] min-w-19 justify-items-center gap-1 text-center text-small font-semibold">
      <span className={`grid size-13 place-items-center rounded-panel ${color}`}>
        <Icon name={icon} />
      </span>
      <span className="max-w-full wrap-anywhere">{name}</span>
    </div>
  );
}
