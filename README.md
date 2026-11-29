# Draw Steel Stat Block Styling

A Foundry VTT module for the [Draw Steel](https://foundryvtt.com/packages/draw-steel)
system that renders NPC actor sheets in a style similar to the official books.
<img width="523" height="609" alt="image" src="https://github.com/user-attachments/assets/e9a86492-048f-4471-bf9d-8f48ac738fbf" />
<img width="1373" height="697" alt="image" src="https://github.com/user-attachments/assets/7b194dc9-5c66-42c6-a999-370572ededbf" />

## Requirements

- Foundry VTT **v14** (Stable)
- Draw Steel System **v1.0.1+**

## Usage

1. Enable the module in the world's *Manage Modules* dialog.
2. Open any NPC actor sheet.
3. Click the cog icon in the window header → *Sheet Configuration*.
4. Select **Draw Steel Stat Block** and save.

The sheet will re-render in the new style. Switch back to the system default sheet
the same way.

### Minions

Draw Steel 1.2 gives minions their own sheet, set per actor in the compendiums, so it
would win over a world default. While the module setting **Use the stat block for minions**
is on (the default), minions set to the system's minion sheet open in the stat block instead.
Turn it off in *Configure Settings* to get the system minion sheet back. Actor data is
not changed either way.

## API

Other modules can render one ability exactly as the stat block does:

```js
const api = game.modules.get("draw-steel-stat-block-styling").api;
const html = await api.renderAbility(item);   // an ability Item; returns an HTML string
const data = await api.prepareAbility(item);  // the display data the ability partial renders
```

The HTML is wrapped in `<div class="ds-statblock ds-ability-standalone">`, which carries the
stat block's colours, fonts and tier layout outside the sheet (light, or dark when the OS
prefers dark). It has no sheet buttons (use, edit). The API is set in the `init` hook.
Draw Steel Monster Tactics uses it for the ability pop-out in its panel.

## License

MIT
