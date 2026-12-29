# Design

How the interface of VIE looks, which parts it is made of, and how to add a page.

**Status:** built, after M2. Run `pnpm dev` and open http://localhost:3001/components to see every part.

## The idea

- **The photo is the most important thing.** The page around it is quiet: gray ground, white cards, one blue.
- **Blue means one of three things:** the main action, what is chosen, or what VIE found. Do not use it as decoration.
- **3D helps to read a result.** Boxes that cover each other on a flat photo come apart when they lift off it.
- **Plain words.** Say what happened and what to do next.
- **No renovation words in the code.** Names of objects come from the data.

## The menu

It is made from the page files. Each page is in one of three groups:

| Group | For | On a computer | On a phone |
|---|---|---|---|
| `Photos` | The work with photos | Left side, first | Bar at the bottom |
| `Set up` | What people choose before the work, such as an AI or a template | Left side, second | Bar at the bottom |
| `Help` | Pages that people seldom need, such as Status | Left side, small and at the bottom | Icon next to the light and dark button |

The bar on a phone has space for five pages. An admin has five now, and a user three. Think about `Help` before you add one more.

## A result

People ask four things here, and each has its own place: what is in my photo, what condition is it in, where is this one, and is the AI right?

- **The photo says what is there.** Every object has marks at its corners in its own color, and its name where nothing else is. Without a free place, only its number stays. A small photo, such as on a phone, has only numbers.
- **What a person chooses stays bright, and the rest goes dark.** This works for one object and for a group, from the photo, from the list and with the arrows.
- **One switch on the photo:** `Objects`, `Photo` with nothing on it, and `3D`. A result opens flat, because in 3D the photo is smaller and the objects leave their place.
- **The details are under the photo,** with every value, and Right, Wrong and Rename. The photo and the details stay in view while the list moves. On a phone the details are at the bottom, near the thumb.
- **A bar shows one attribute of all objects,** such as "Good 19" and "Worn 3", and its buttons show only those. It takes the first attribute in words with different values, so it works for every template. It is blue, because VIE does not know which value is bad, and the rarest value has the strongest blue. Only when the values are colors, such as "Grey" and "Brown", each has its real color. All other attributes are in the Filter menu.
- **A color has a square next to it, everywhere,** because nobody can read "#a88d72". It can be a code or a word. `features/analyses/colors-in-words.ts` finds both, and `ValueInWords` shows them.
- **Every object in the list has a picture,** cut out of the photo, with its number, its name and the attribute of the bar. A person sees a wrong name without looking for the object.
- **Objects with the same name are a group,** and groups come first. "Select all" chooses all of them, also for Right, Wrong and Rename. An answer for a group keeps an earlier answer about one object in it. What is there only once is under "One of each".
- **Right, Wrong and Rename** never change the answer of the AI, and the page shows the two apart. Until Core stores corrections (M6), they are saved only in this browser: other people and other software do not get them, and the page says so.
- **Data has the full width of the page** and three views: `Table` to read it, `JSON` as other software gets it, and `Use in software` with the address for a program and the whole answer. The exact AI model is there too.

**A result of a [template](../VIE-MASTER-SPECIFICATION.md)** looks the same: everything with a place on the photo is an object, with groups, pictures and checks. `features/analyses/read-answer.ts` finds them in an answer of any shape:

- A thing in a list has the name in its first text, such as "window". A group in a field has the name of the field, so `walls` are "Walls" and not "Plaster". When the place comes first and no field is a name, the list gives the name, such as "People".
- Fields about the whole photo, such as the kind of room, are not in the list. They are in "About the photo", next to the picture, and a short first one is also under the title. Nothing is left out, and `Data` has the JSON exactly as other software gets it.
- An answer without any place, such as a receipt, has no list of objects. It shows its fields in words, next to the plain photo.

**The page of a template shows such a result before there is a photo,** so a person sees what their fields will look like while they write them.

- It is made of the same parts as the real page: `readAnswer`, `AnnotatedPhoto`, `ResultSummary`, `ObjectCards` and `Attributes`. Do not draw them again for it. What looks wrong there is also wrong in a result.
- `features/templates/sample-result.ts` makes up the values, and `sample-picture.ts` draws forms in place of a photo. Both know nothing about the subject of the template, so a thing is "Name 1" and not "Sofa". The page says that the values are made up.
- "Where each field goes" is not a second list of rules. `where-fields-go.ts` gives the functions of the result page an answer in which every field has its own value, and looks where each value is afterwards.
- "To show more" is only there when something is missing, such as a place for each thing. It says which field to add, in the words of the view that is open: `Fields` or `JSON`.
- Right, Wrong and Rename are not in it, because there is nothing to check yet.

## History

- One card stands for one photo on one day, also when several AIs or templates looked at it. The card shows each result, and names the template unless it is Renovation.
- The page `/compare` puts the results of one photo next to each other, and marks the kinds of objects where the AIs differ. It compares only the numbers of objects, not their places. Only a card opens it, so it is not in the menu. It compares only results of the same template.

## Login and people

- **The first start and the login show no menu and no name,** because nothing behind them can be opened yet. They have one form and one `solid` button. On the internet, the first start also has the field **VIE password**, above the others.
- **A wrong password never says which part was wrong.** An error about one field is at that field, and the text that a person typed stays.
- **After the login a person is where they wanted to be.** The address has it in `next`, and only a path of VIE counts.
- **The name of the person is a button in the header.** It opens "Change password" and "Log out". The page to change a password is not in the menu.
- **What a person may not do is not there.** A user sees no "AI models", no "Users" and no buttons to change templates, instead of blocked ones. Someone who types such an address reads "Only an admin can open this page." This only helps people. Core checks every request itself.
- **Your own line on the page Users has "You" and no buttons,** so nobody locks themselves out. Blocking and another role ask first, like deleting.
- **`/status` works without a login,** because it helps when nothing else works.

## Colors, type and corners

They are all in `apps/web/app/globals.css`, once for light and once for dark. The colors, text sizes and corners of Tailwind are switched off, so only these work:

| For | Classes |
|---|---|
| The page and what lies on it | `bg-ground`, `bg-card` |
| Text | `text-ink`, `text-ink-soft` |
| Lines, and the edge of something people can use | `border-line`, `border-edge` |
| The main action, and what is chosen or found | `bg-signal` with `text-on-signal`, `bg-signal-band` with `text-signal-ink` |
| A state: `ok`, `warn`, `bad` or `idle` | `bg-ok-band` with `text-ok-ink`, and the same for the others |
| Text sizes, from small to large | `text-small`, `text-base`, `text-lead`, `text-title`, `text-page`, `text-verdict` |
| Corners | `rounded-code`, `rounded-control`, `rounded-panel` |

The only other colors are the real ones of values such as "Brown", and the marks on a photo: ten bright ones in `apps/web/features/analyses/pick-colors.ts`. Every object has one, on its marks, on its number and in the list, and boxes next to each other get different ones. The marks have black text and black edges, so they are readable on every photo. A color never says something alone, because some people cannot see the difference: the number is always there too.

**To change a color everywhere,** change its value in `globals.css`, in the light list and in the dark list. For `ground`, also change `themeColor` in `apps/web/app/layout.tsx`, the first color of the edge of the browser on a phone. Then run the browser tests, because they check the contrast.

## Shared parts

They are in `apps/web/ui/`. Use them before you write your own.

| Part | Use it for |
|---|---|
| `Button`, `ButtonLink` | An action, and a link that looks like one. `tone` is `solid`, `outline`, `quiet` or `danger`. Use one `solid` on a page or card. |
| `DeleteButton` | Deleting. It asks first. |
| `ConfirmButton` | Something else that needs a question first, such as blocking a person |
| `Card`, `PhotoCard` | A white area, and a photo with a title that opens a page |
| `Notice`, `Badge`, `Band` | A message, the state of one thing, and the answer of a whole page |
| `Page`, `PageTitle` | The space for a page, and its title with an intro and buttons. A page file has both already. |
| `Facts` | Names with their values |
| `EmptyState`, `Loading` | Nothing is there yet, or not yet loaded |
| `FormField` | A control with its label, help and error |
| `Choice` | A few buttons of which one is chosen. Not more than fit on one line. |
| `Dropdown` | A button that opens a list of choices, with titles. For more than a `Choice` can hold. `align="right"` when it is at the right edge. |
| `ShareBar`, `Meter` | How many there are of each kind, with a button for each, and how much of one thing is done or certain |
| `ColorSquare` | A real color next to its name, such as "Brown" |
| `Icon` | A small drawing next to words |
| `Stage` | Something in 3D. See [Rules for 3D](#rules-for-3d). |

A button that cannot be used now gets `blocked`, not `disabled`. It keeps the focus, so a person with a keyboard does not lose their place.

## Add a page

Add one file to `apps/web/screens/`. This one is complete:

```tsx
import { analysisListSchema } from "@vie/contracts";
import { definePage, list } from "../kit";

export default definePage({
  path: "/results",
  title: "Results",
  description: "Every analysis in a simple list.",
  menu: { group: "Photos", icon: "blocks", order: 3 },
  intro: "Every analysis, newest first.",
  blocks: [
    list({
      from: "/api/v1/analyses",
      schema: analysisListSchema,
      columns: { ai_name: "AI", status: "State", object_count: "Objects" },
      empty: {
        text: "No photo has been analyzed yet.",
        link: { href: "/", name: "Analyze a photo" },
      },
    }),
  ],
});
```

The page now has its address, its place in the menu, the name of its browser tab, and its loading, empty and failed states.

| Setting | Does |
|---|---|
| `menu` | The [group](#the-menu), icon and place in the menu. Leave it out for a page that only other pages open. |
| `actions` | Buttons next to the title |
| `ownTitle: true` | A block shows the title itself, for example because it changes |
| `forAdmins: true` | Only an admin sees it in the menu and can open it. Core must refuse the requests of a user too. |
| `withoutLogin: true` | It also opens when nobody is logged in. Only Status has this. |
| `onlyInDevelopment: true` | The page does not exist in the version that people use |

A page with a changing part in its address, such as `/analyses/<id>`, is not a page file. It is a normal Next.js page in `apps/web/app/`, and it uses `Page` itself.

## Blocks

A block loads its data, checks it and shows every state. They are in `apps/web/kit/`.

| Block | Shows | You give it |
|---|---|---|
| `list` | Rows | `from`, `schema`, `columns`, `empty` |
| `cards` | A card for each item. `groupBy` puts them in groups, such as days. | `from`, `schema`, `card`, `empty` |
| `form` | Fields and a button that sends them | `title`, `to`, `body`, `answer`, `fields`, `button`, `done` |
| `facts` | A few values. `big` is for important numbers. | `from`, `schema`, `show` |
| `notice` | A message that is always there | `text` |

- `from` and `to` are addresses in the API of Core. `schema`, `body` and `answer` come from `packages/contracts`.
- `list` and `cards` load page by page. With `canChange`, they look for news while an item can still change.
- After a form is sent, the lists and facts on the page with the same address load again.
- A problem that Core reports for a field appears at that field.

## Write your own part

Do this when no block fits, for example for the photo of a result. Put it in `apps/web/features/<subject>/` and use it as a block: `blocks: [<MyPart />]`.

- Build it from the shared parts. It must not contain `<main>`, because the page has that already.
- When a second page needs it, move what they share to `ui/`, or to `kit/` if it loads data.
- `ui/` and `kit/` must not import from `features/`. `pnpm check` stops this. See [Code structure](architecture/CODE-STRUCTURE.md#the-shape-of-the-web-app).
- Show a new shared part on the page `/components`, in `features/components/part-examples.tsx`.

## Rules for 3D

`Stage` is the only place for 3D.

1. **The browser does it,** with CSS. VIE has no 3D library.
2. **Height is not distance.** It only keeps things apart, and small objects lift highest. The page of a result says so. VIE does not know how far away something is.
3. **There is always a flat view** of a result, with the same boxes and numbers. A result opens flat on every screen, 3D is one press away, and the browser remembers the choice.
4. **Dragging is never the only way.** The arrow keys and buttons turn it too.
   - An object to play with, such as the layers on Home, gets `canSpin`. It turns all the way around, and turns on a little when a person lets go. Give it `pivot`, half of the highest `--height`, so it turns around its own middle.
   - A layer with words gets `backface-hidden` and a `stage-back` next to it, so nobody sees the words mirrored.
5. **Nothing is only in the picture.** The list next to the photo says the same in words.
6. **Respect "reduce motion".** The scene then does not follow the mouse, does not turn on by itself, and turning has no animation.
7. **A picture that only decorates** gets `canTurn={false}` and is hidden from screen readers.

Everything in a scene has the class `stage-layer` and a `--height` from 0 to 1:

```tsx
<Stage ratio={1.5} mode={mode} label="Example in 3D. The arrow keys turn it." className="h-96">
  <div className="stage-layer inset-0 bg-card" />
  <div
    className="stage-layer top-1/4 left-1/4 size-1/3 bg-signal"
    style={{ "--height": 0.5 } as React.CSSProperties}
  />
</Stage>
```

## Every page

- Works from 320 px wide, and with text at 200%, without scrolling sideways.
- Works in light and in dark. VIE follows the computer or phone until a person presses the sun or moon next to the name. A page does nothing for it, as long as it uses only the colors above.
- Works with only a keyboard, and every button and link is at least 44 px high.
- Has a loading, an empty and a failed state. The blocks have them already.
