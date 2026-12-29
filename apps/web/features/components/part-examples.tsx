"use client";

import { useState } from "react";
import { Button, ButtonLink, TEXT_LINK } from "../../ui/button";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { ConfirmButton } from "../../ui/confirm-button";
import { Dropdown } from "../../ui/dropdown";
import { FormField, INPUT } from "../../ui/form-field";
import { Meter } from "../../ui/meter";
import { Badge, Band, Notice, type Tone } from "../../ui/notice";
import { EmptyState, Facts, Loading } from "../../ui/page";
import { ShareBar } from "../../ui/share-bar";
import { Stage, type StageMode } from "../../ui/stage";

const TONES: Tone[] = ["idle", "ok", "warn", "bad", "signal"];

/** One part or block, with its name in the code and what it is for. */
export function Example({
  name,
  use,
  children,
}: {
  name: string;
  use: string;
  children: React.ReactNode;
}) {
  return (
    <section className="pb-5">
      <h2 className="text-title font-bold">{name}</h2>
      <p className="pb-3 text-ink-soft">{use}</p>
      {children}
    </section>
  );
}

const ROW = "flex flex-wrap items-center gap-3";

/** Every shared part of the folder "ui". */
export function PartExamples() {
  const [pressed, setPressed] = useState(0);
  return (
    <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
      <Example name="Button" use="Does something. Use one solid button on a page or card.">
        <Card className={`p-5 ${ROW}`}>
          {(["solid", "outline", "quiet", "danger"] as const).map((tone) => (
            <Button
              key={tone}
              tone={tone}
              onClick={() => {
                setPressed(pressed + 1);
              }}
            >
              {tone}
            </Button>
          ))}
          <Button tone="solid" size="large" icon="plus">
            large
          </Button>
          <Button size="icon" icon="copy" aria-label="Only an icon" />
          <Button blocked>blocked</Button>
          <span role="status">Pressed: {pressed}</span>
        </Card>
      </Example>
      <Example
        name="Confirm button"
        use="Asks before it does something that a person may not expect. DeleteButton is made of it."
      >
        <Card className="p-5">
          <ConfirmButton
            action="Press it"
            question="Press this button?"
            busy="Pressing…"
            onConfirm={() => Promise.resolve(pressed + 1)}
            onDone={setPressed}
          >
            The number next to the other buttons becomes one higher.
          </ConfirmButton>
        </Card>
      </Example>
      <Example name="ButtonLink and TEXT_LINK" use="Opens another page.">
        <Card className={`p-5 ${ROW}`}>
          <ButtonLink href="/" icon="photo">
            Analyze a photo
          </ButtonLink>
          <a href="#card" className={TEXT_LINK}>
            A link between words
          </a>
        </Card>
      </Example>
      <Example name="Card" use="A white area for things that belong together.">
        <Card id="card">Anything can be in a card.</Card>
      </Example>
      <Example name="Badge" use="One or two words about the state of something.">
        <Card className={`p-5 ${ROW}`}>
          {TONES.map((tone) => (
            <Badge key={tone} tone={tone}>
              {tone}
            </Badge>
          ))}
        </Card>
      </Example>
      <Example name="Notice" use="A message on the page, in the same tones.">
        <div className="grid gap-2">
          {TONES.map((tone) => (
            <Notice key={tone} tone={tone}>
              This is {tone}.
            </Notice>
          ))}
        </div>
      </Example>
      <div>
        <Example name="Band" use="The answer of a whole page.">
          <Band tone="ok">
            <p className="text-page font-bold">Everything is working</p>
          </Band>
        </Example>
        <Example name="Facts" use="Names with their values.">
          <Card>
            <Facts
              facts={[
                ["Photos", 128],
                ["Total time", "11 s"],
              ]}
            />
          </Card>
        </Example>
      </div>
      <Example name="EmptyState" use="Nothing is there yet. Says what to do next.">
        <EmptyState text="There are no photos yet.">
          <ButtonLink href="/">Analyze a photo</ButtonLink>
        </EmptyState>
      </Example>
      <Example name="Loading" use="In the place of something that still loads.">
        <Loading />
      </Example>
      <Example name="FormField" use="Connects a control with its label, help and error.">
        <Card className="grid gap-4 p-5">
          <FormField label="Name" hint="You can choose any name." error={undefined}>
            {(control) => <input {...control} className={INPUT} />}
          </FormField>
          <FormField label="Address" error="Write the address.">
            {(control) => <input {...control} className={INPUT} />}
          </FormField>
        </Card>
      </Example>
      <DropdownExample />
      <ShareExample />
      <StageExample />
    </div>
  );
}

const LAYERS = [
  { name: "A", height: 0.2, place: "left-[8%] top-[12%] h-[70%] w-[50%]" },
  { name: "B", height: 0.6, place: "left-[40%] top-[30%] h-[50%] w-[40%]" },
  { name: "C", height: 1, place: "left-[52%] top-[42%] h-[24%] w-[18%]" },
];

function DropdownExample() {
  const [color, setColor] = useState<string | null>(null);
  const option = (name: string, value: string | null) => ({
    key: name,
    name,
    isOn: color === value,
    onChoose: () => {
      setColor(value);
    },
  });
  return (
    <Example name="Dropdown" use="Opens a list of choices, when buttons would fill the page.">
      <Card className="p-5">
        <Dropdown
          icon="filter"
          isOn={color !== null}
          groups={[
            { title: null, options: [option("All", null)] },
            { title: "Color", options: [option("Red", "Red"), option("Blue", "Blue")] },
          ]}
        >
          {color ?? "Filter"}
        </Dropdown>
      </Card>
    </Example>
  );
}

const KINDS = [
  { name: "Good", count: 14 },
  { name: "Worn", count: 5 },
  { name: "Damaged", count: 1 },
];

function ShareExample() {
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <Example
      name="Share bar and Meter"
      use="How many there are of each kind, with a button for each. The meter is for one number, such as what is done."
    >
      <Card className="grid gap-5 p-5">
        <ShareBar
          label="Show only one condition"
          parts={KINDS.map(({ name, count }) => ({
            key: name,
            name,
            count,
            isOn: chosen === name,
            onPress: () => {
              setChosen(chosen === name ? null : name);
            },
          }))}
        />
        <div>
          <Meter share={0.6} className="max-w-96" />
          <p className="pt-1.5 text-small text-ink-soft">12 of 20 checked</p>
        </div>
      </Card>
    </Example>
  );
}

function StageExample() {
  const [mode, setMode] = useState<StageMode>("3d");
  return (
    <Example name="Stage and Choice" use="Shows layers in 3D, always with a flat view to choose.">
      <Stage
        ratio={1.5}
        mode={mode}
        label="Three layers in 3D. Turn them with the arrow keys."
        depth="7rem"
        className="h-96"
        tools={
          <Choice
            label="View"
            options={[
              ["flat", "Flat"],
              ["3d", "3D"],
            ]}
            value={mode}
            onChange={setMode}
          />
        }
      >
        <div className="stage-layer inset-0 rounded-control bg-card" />
        {LAYERS.map(({ name, height, place }) => (
          <div
            key={name}
            className={`stage-layer border-3 border-signal bg-signal-band p-1 font-bold text-signal-ink ${place}`}
            style={{ "--height": height } as React.CSSProperties}
          >
            {name}
          </div>
        ))}
      </Stage>
    </Example>
  );
}
