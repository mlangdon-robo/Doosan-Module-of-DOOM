# Module of DOOM

A TypeScript Doom-format game that runs as a main-screen module in Doosan's Dr.DART IDE. The project follows the [Dr.DART sample layout](https://github.com/Dr-Dart/user-module-sample-user-command): a workspace `manifest.json`, a `com.doom.module` package, and a React screen registered through `dart-api`.

The engine reads the same on-disk lumps Chocolate Doom reads (`THINGS`, `LINEDEFS`, `SIDEDEFS`, `VERTEXES`, `SECTORS`, `TEXTURE1`, `PNAMES`, `PLAYPAL`, patches, and flats). It is an original TypeScript program. It does not copy Chocolate Doom's C sources, and it does not ship a commercial WAD.

The screen never calls robot motion APIs. Playing it does not move the arm.

## Play it in a browser

From `com.doom.module`:

```bash
npm install
npm test
npm run preview
```

Open http://127.0.0.1:4173 . The built-in hangar is an original map: open the door, clear the arena, and use the striped east wall to exit.

Controls: WASD move, arrows turn, Shift run, Space fire, E use, Tab map, 1/2 weapons. The pads under the view are for a touch pendant.

## Load a WAD

Use **Load WAD** and pick a file you are allowed to play: Freedoom, the Doom shareware `doom1.wad`, or a registered IWAD you own. Vanilla and limit-removing maps (`E1M1`, `MAP01`) are supported. UDMF and ZDoom extended node formats are not.

Implemented line types are doors (`1`, `2`, `26`–`28`, `31`–`34`, `46`, `61`, `63`, `86`, `90`, `103`, `105`, `117`, `118`) and exits (`11`, `51`, `52`, `124`). Nukage sector types `4`, `5`, `7`, `11`, and `16` deal damage. Other specials are ignored. Monsters use a simplified hitscan or melee attack, and ammo is one shared pool.

## Open it in Dr.DART

1. Install Node.js 18.18 or newer, the Doosan Dart-IDE VS Code extension, and Dart-Service 3.
2. Open this folder (`Module_of_DOOM`), not only the inner package.
3. `com.doom.module/libs/dart-api` is the SDK 5 library. `System.registerModuleMainClassCreator` has to call the pendant's `window.registerModuleMainClassCreator`. A local stand-in never does that, so the resulting `.dm` does not register.
4. Build from the IDE, or from `com.doom.module` run `npm run build`. The package is written to `com.doom.module/output/com.doom.module_1.0.0.dm`.
5. Install that module on Dart-Platform. It appears as the main screen **Module of DOOM**.

`DoomScreen` is the UI component and `DoomService` is the background component. Both are registered from `com.doom.module/src/index.tsx`.
