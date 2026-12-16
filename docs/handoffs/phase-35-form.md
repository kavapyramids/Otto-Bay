# Phase 35: the car form and the car's Map pop-up

Notes from the worker that built the car form and the Map pop-up (slice 3). Kept apart from `phase-35.md` so the merge stays clean.

## What was built

- `src/components/CarForm.tsx`: the one car form. Used by the Map pop-up (Add a car in a free bay, Edit details on a car) and meant for the Cars page's "Add a car" button.
- `src/components/CarFormBits.tsx`: the parts of it: `NewOrUsedChoice` (two-button radio group), `SwitchRow` (a checkbox with the switch role), `ColourField` (type to filter, swatches, `Add "X"` then the closest paint), `Field`, `Swatch`.
- `src/components/YardMap.tsx`: the car pop-up now follows the mock-up. Status tags (Sold, Unavailable) beside the status, the Needs groom / Ready pair, the Edit details fold holding `CarForm mode="edit"`, Notes, History, and Picked up (sold car, with the confirm) or Remove car (unsold). The stop-gap Sold and On hold buttons and the Cleaned button are gone (Ready does what Cleaned did).
- `src/components/Drawer.tsx` and `src/index.css`: a new `look="car"`. A laptop keeps the right-hand panel. A phone gets a centred panel over the dimmed map, 0.75rem each side, between the header and the tab bar; short content sits in the middle, tall content fills the space and scrolls inside itself. Only the car pop-up and the car form use it; every other sheet is unchanged. `--car-panel-top` (default 4.5rem, the header's height) can be set if the header grows.
- `src/components/BayField.tsx`: takes an optional `label` (the car form calls it "Where").
- `src/components/CarStatus.tsx`: `StatusTag` takes an optional `label` (used for "Unavailable").
- `src/components/MoveCarPicker.tsx` and `src/components/LotBays.tsx`: a car with no rego reads "Stock 40217" in their words and accessible names. The plate drawn on a bay still shows the bare number (it has no room for the word).

## `CarForm` props (stable, for the Cars page)

```ts
interface CarFormProps {
  mode: 'add' | 'edit'
  /** Edit: the car as the board has it now (a Car from state.cars). */
  car?: Car
  /** Add: values the form starts with, for example { yardId, slot } of the bay it was opened from. */
  start?: Partial<CarDraft>
  /** The car was saved; receives the car as saved (a registered stock car now has its rego as its key). */
  onDone: (car: Car) => void
  /** Cancel was pressed; the host closes the panel. */
  onCancel: () => void
  /** Show the database's refusal inside the form (default true). Pass false when the host shows useApp().error itself. */
  showError?: boolean
}
```

- It renders a `<form>` (named "Add a car" or "Edit GBA202" / "Edit Stock 40217") and nothing around it: the host supplies the panel, the heading and the focus. In add mode the New button carries `data-autofocus`.
- Add: needs New or Used and a colour from the list, then calls `addCar`, then `addCarNote` for the first note when one was typed.
- Edit: never changes the status. Sold and Unavailable save the moment they are flipped (`setCarFlag`), not on Save. Everything else saves with Save (`editCar`). Re-key the form (as the pop-up does) when the car changes under it, or it keeps what it was opened with.
- To open the Add form from a page of its own, wrap it in `<Drawer look="car" labelledBy="...">` with a heading, as `NewCarPanel` in `YardMap.tsx` does.
- "Send a job" in the edit form is a link to `/office?rego=<key>`, which the Office page already turns into the Send a job panel filled in. It is hidden for anyone who cannot create jobs.

## Decisions and small calls

- Keys: the two Rego / Stock number fields carry `key`s, because React otherwise reuses the input and a stock number leaks into the Rego box when Registered is switched on.
- Escape in the colour list closes the list first; the panel closes on the next press.
- A colour that is not in the list cannot be saved; the form says "Pick a colour from the list.".
- The "Where" choice is the existing bay picker (choose a bay on a map, or Not in a yard).
- Add form note: the first note is a second write after the car. If the note is refused (daily limit) the car is already added; the form stays open and says so.

## Tests

- `src/components/CarForm.test.tsx`, `src/components/YardMapCar.test.tsx` (with `carTestKit.tsx`), and the updated `src/components/YardMap.test.tsx`.
- `e2e/car-form.spec.ts` (add registered, add stock then register, new colour, Sold set and clear, groomer cannot, Picked up, the pair, phone panel position), the Sold test in `e2e/cars-and-alerts.spec.ts` updated.
- `e2e/car-form-shots.spec.ts` writes the pictures: `PHASE35_SHOTS=docs/handoffs/screens/phase-35 npx playwright test --project=desktop car-form-shots`.
