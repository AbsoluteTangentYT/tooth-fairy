# Milk Teeth

One fight against the Tooth Fairy, for a desktop browser.

You are the Sleepless Knight, a tin soldier under a child's pillow. Ten milk teeth are in your keeping and they are also
your life. She has come to collect. She is very polite about it, and she always pays.

## Start it

The game is plain files, but a browser only loads them from a web server. In this folder:

    python3 -m http.server 8000

Then open http://localhost:8000. It needs no connection to the internet and no installation. A current Chrome, Edge,
Firefox or Safari with WebGL 2 will do. If it does not run smoothly, choose *Settings > Picture > Fast*.

## Controls

|                     | Keyboard and mouse  | Controller            |
|---------------------|---------------------|-----------------------|
| Walk, look          | WASD, mouse         | left and right stick  |
| Cut                 | left button         | RB                    |
| Cut deeper (hold)   | E                   | RT                    |
| Guard, turn a blow  | right button        | LB                    |
| Roll                | Space               | B                     |
| Run                 | Shift               | hold B                |
| Slide under her     | Space while running | B while running       |
| Spend a coin        | F                   | LT                    |
| Throw a tooth       | R                   | Y                     |
| Lock on to her      | Q                   | right stick pressed   |
| Pause               | Esc                 | START                 |

*Practice* in the menu is the same fight, but you can not die in it. *Practice one blow* has her do the same thing again and
again until you know it.

## The teeth

- Every blow knocks teeth out of you. Walk over them and they go back in. The next blow breaks those for good.
- A tooth that lies there too long goes bad. Put back in, it cracks the one beside it. Look at your row of teeth.
- A bad one is good for something: throw it to her, or cut at it where it lies and it flies in her face.
- She pays a coin for every good tooth she takes, and coins buy your strongest blow.
- When she has you in her fist, hammer the buttons. Or hold still, and bite.
- White glint: the blow can be turned. Red glint: get out of the way.
- She remembers how you fought, and how the last night ended.

## What is where

| | |
|---|---|
| `index.html`, `style.css` | the page |
| `src/main.js`   | start, loop, the states of the game |
| `src/core/`     | input, camera, settings, events, mathematics, the look of rot |
| `src/game/`     | who hits whom, loose teeth and coins, how far the night has gone bad |
| `src/player/`   | the knight: model, cloth, movement, moves |
| `src/boss/`     | the fairy: model, movement, attacks, her head |
| `src/world/`    | the bed, the graves, the sky, the jaw |
| `src/fx/`       | picture: light, mist, particles, colours |
| `src/audio/`, `assets/audio/` | sound and music, all of it computed (`notes/audio` has the instruments) |
| `src/ui/`       | menus, the row of teeth, lessons |
| `lib/three/`    | three.js, MIT licence, in its folder |
| `fonts/`        | IM Fell and Cormorant, SIL Open Font Licence, in their folder |
| `notes/audio/` | the instruments the sound was made with; the game does not need them |

There is not one model, texture or recording in here that was not made by the code in this folder.
