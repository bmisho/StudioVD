# StudioVD user guide

StudioVD builds an assembly from CAD parts, makes it move like the real mechanism, and maps
what it does electrically, mechanically, with fluids and with light in a schematic that solves
as you edit. This guide follows a project from empty to simulated. Keyboard shortcuts are
listed under Help › Keyboard Shortcuts (F1).

## The window

- **Left**: the Scene tree (groups, parts, mates) and the Library.
- **Centre**: the 3D view and the schematic, side by side or stacked (View menu); either can
  be maximized from its header.
- **Right**: Properties of what is selected.
- **Bottom**: the status bar (unsaved changes, selection, mode, the simulation's state).

Mouse (default, SolidWorks-style): middle-drag orbits, Ctrl+middle-drag pans, the wheel zooms
to the cursor. Other presets (Fusion, Onshape, Blender) are under View › Mouse Navigation.
F fits everything; Ctrl+1…7 are the standard views.

## Parts

- **File › Import** (Ctrl+I) or drop files on the window: STEP, IGES, glTF/GLB, OBJ, STL.
  STL and OBJ ask for their unit (mm by default); a model's hierarchy becomes groups.
- **Downloads as a zip** (GrabCAD and similar sites): pick or drop the `.zip` itself. The
  Import dialog lists the models inside (with the materials and textures they name); anything
  else is listed as skipped. Native CAD files (SolidWorks `.SLDPRT`/`.SLDASM`, Inventor,
  Fusion, CATIA...) cannot be read: download or export STEP instead. StudioVD never fetches
  from those sites itself, and a downloaded model keeps the licence its author gave it.
- Select in the 3D view or the tree; Ctrl-click adds or removes. **Box selection**: drag
  with the left button over empty space; dragged rightward the box selects what lies
  entirely inside it, dragged leftward everything it touches (Ctrl adds to the selection).
  **Edit › Select All** (Ctrl+A) selects everything; a selection of several items, or an
  assembly's group, gets one move/rotate gizmo and moves as one, mated parts included.
  **Drag** a part (or a
  library component) in the 3D view to slide it along the ground; hold **Shift** to move it
  straight up or down. Everything mated to it moves along, and each drag is one undo step.
  Move (T) and rotate (R) with the gizmo for exact moves; a right click opens a context menu.
  Ctrl+G groups, Delete deletes, Ctrl+Z / Ctrl+Y undo and redo every change.
- **Materials**: pick a preset or make your own in the part's Material section (colour,
  metal, roughness, glass, emissive, density for mass, texture maps). A slot of a multi-colour
  import can have its own material.
- **Display style** (View): shaded, shaded with edges, wireframe, X-ray.

## Assembling

1. **Place Anchor** (toolbar): hover a face, edge or hole; StudioVD proposes a point, plane
   or axis; click to place it. The tool then goes back to Select; **Shift**+click to place
   several in a row. Anchors carry interface tags (`bore-8mm`) used for snapping. To put an
   anchor right, select it (from its part's Anchors list): **Place again on the part…** and
   click where it goes (it keeps its mates and cables), **Point along** ±X/±Y/±Z of the part,
   **Turn 90°** about its direction, **In**/**Out** along it by a step, or type its origin.
   Selected parts show their anchors only with View › Show Anchors of Selected Parts; Place
   Anchor and Mate always show them.
2. **Mate** (toolbar): pick two anchors and a type (fixed, revolute, prismatic, spherical).
   The part that is not grounded moves onto the other; flip and angle offset adjust it.
   Revolute and prismatic mates can have limits.
3. **Couple** two mates (select both): gears, rack and pinion, lead screw, with the ratio
   suggested from the parts.
4. Ground a part (Edit › Grounded) to fix it in place. The tree shows each moving part's
   degrees of freedom and any conflict.

## Cables

**Cable** (toolbar): click where a cable starts (a lug, a pad, a jack's contact, or any
surface), click the "Cable through" of any zip tie it should pass, then click where it ends.
The cable is cut to its route plus a little, and the tool stays on for the next one (Esc to
stop). Or select two anchors and choose **Cable** in Properties. A cable leaves each end
straight along its anchor, then curves to the other; in the 3D view it is kept out of the
parts, lying on their surfaces where it would cross them.

**Zip ties** (Library: "Zip tie", "Zip tie on a mount" for walls) size themselves to the
cables the Cable tool runs through them; a tie's Properties show the bundle and offer **Fit to
its cables**.

- **Length (mm)** is the length as cut. Properties show the route and the spare; the spare is
  laid as **Arcs** (bulging away from the surfaces its ends are on), **Waves** or one **Coil**.
  A cable shorter than its route is drawn taut and marked "Too short by … mm" (in Properties
  and the Scene tree); **Fit to route + 10%** cuts it to fit. It is never stretched.
- **Route**: **Add waypoints by clicking**, then click surfaces in the 3D view in the order
  the cable should pass them (Esc to finish). **Add waypoint** routes it through an existing
  anchor, such as a cable clip's or zip tie's "Cable through" anchor. Reorder waypoints with
  the arrows, place one again with the crosshair, or remove it. Deleting a waypoint's part takes it out of the route; deleting an
  end deletes the cable.
- **Look**: a wire colour (one shared material per colour), a hook-up wire size (16–30 AWG
  sets the diameter), **One wire** or a **Twisted pair** (one twist every … mm), and how far it
  leaves each end straight.
- **File › Export › Cable Cut List (.csv)** lists every cable: name, colour, diameter, wires,
  length, waypoints, and a note for one that is too short.

- **Bends**: says when a cable cannot lie where it is without bending tighter than its smallest
  inside radius (2 × its diameter, 3 × for a pair, from NASA's workmanship guide, or your own).
  It counts the cut length, the straight ends, the waypoints and the parts in the way, not the
  kinks of the drawing. **Set a length that fits** lengthens it until it can. A cable with no
  room between parts is marked as pinched.
- **Carries**: pick the schematic wire each conductor is. Its gauge and length are then a real
  resistance in the simulation, so you see the voltage and power it loses, and a warning in
  Results when it carries more than its rating. The built-in ratings are for one wire in free
  air at 30 °C; set your own for a closed box. A supply and its return are two wires.

Cables are drawn, not simulated: they are kept out of the parts where they can be (waypoints are
how you steer them) and never move a part.

## Testing the mechanism

**Test mode** (toolbar) runs physics with collisions: drag a part and everything mated to it
follows its joints; parts that overlap at the start are listed and ignore each other. Each
part's collision shape (hull, convex pieces, box, exact mesh for grounded parts, none) is in
its Properties. Mate readouts show the live angle or travel. **Apply Pose** keeps the pose you
tested as one undo step; leaving test mode otherwise restores the design pose.

**Power On** (the lightning button) lets the circuit move the mechanism. Add a **Hinge in 3D** or
**Slide in 3D** block to the schematic, wire a motor's or servo's shaft to its axis and both
frames to a ground, and choose the mate in the block's Properties. With the power on, motors and
servos turn their joints, gravity pulls on every part a joint holds, and what the parts weigh or
run into comes back as torque and current in the Results. You can still drag parts, and change
the circuit while it runs. A servo starts from the design pose as the middle of its travel, goes
to the angle its pulse asks for and is pulled away when the load is more than its stall torque.
Joints have no friction of their own, and a motor's rotor weighs nothing. Help › Examples › **Servos move an arm** shows it.

**Your own Arduino program** runs on an Arduino Uno or Nano block, compiled, as the real board would
run it. In the Arduino IDE choose Sketch › Export Compiled Binary; in StudioVD select the board and
choose **Load .hex…** in Properties. Switch on the **Pins in the circuit** that buttons, knobs,
resistors or LEDs are wired to: those then behave as the program sets them, inputs with or without
their pull-up and outputs that give up to 40 mA. The other pins give a signal, a pulse for a servo or
a duty for a motor driver. The program runs in a **Time run** and with the **Power On**, never in the
steady results, and **Serial monitor** shows what it sends. Set the Time run to a step of 0.01 s and a
length of seconds rather than minutes: a minute of the board takes about half a minute to work out. A board with nothing on 5V or VIN runs as
if from its USB plug; one whose supply falls below 2.7 V resets. Tones, interrupts, timers and EEPROM
work; an I²C or SPI module does not answer, and nothing can be typed into the
serial port. The program sees the circuit once per step (8 ms with the power on), so anything quicker,
such as an ultrasonic sensor's echo or an encoder turning fast, is missed. ESP32 and Pico boards keep
their formulas. Help › Examples › **An Arduino program turns a servo** shows it.

**Steppers** turn with the step pulses of a compiled program: wire the board's pins to the driver's
STEP, DIR and EN, and all four coil ends to the motor. Set the driver's microsteps as its jumpers are,
and switch on **Runs while EN is low** for an A4988 or DRV8825. Every step counts, also around a
reversal. A load that needs more torque than the coil current gives makes the motor lose steps, and the
Results say how many. Real steppers get weaker the faster they turn; that is not in here, so leave
room at high speeds. Help › Examples › **A stepper turns a turntable** shows it.

**Check motion** (Properties of a revolute or prismatic mate) takes that joint, and what gears,
belts, racks and screws move with it, through a range in steps. It compares the parts' real
meshes and lists what hits what, from where and how deep, how far the joint moves freely, and
cables that become too short, bend too tightly or get pinched on the way. Click a finding or move
the slider to see that position: moving parts are drawn see-through, colliding ones red with a
dot where they meet. **Use the free range as limits** sets the mate's limits. Overlaps under
0.1 mm are ignored. Joined parts that are modelled in each other (a shaft in a solid housing) are
not checked against each other, and it says so. A joint in a closed loop, such as a crank in
a four-bar linkage or a slider-crank, takes the other joints of the loop with it; where the
linkage goes no further, the range ends there and the result says so. A loop that can move in more
than one way (five bars and five hinges) is refused, because one joint does not decide where it
goes. The check looks at positions, so something thinner
than a step can be missed: use a smaller step.

**Print check** (Properties of a part) says whether the part can be printed on your printer:
whether it fits the build volume, turned on the bed if it has to be; which faces hang and need
support; where walls are thinner than the minimum; and what each round hole suits (letting a
screw through, tapping, a heat-set insert). Set your printer's size once: it is kept on this
computer. **Way up** is by default the one of six that needs least support, and an arrow in the 3D
view shows it. Amber faces need support, red ones are too thin or are holes too small to print;
they show through the part faintly. The limits are rules of thumb from published guides, named under
the result; type your own minimum wall if you know better. The part is never changed.

**Order of assembly** (Properties with nothing selected) works out whether the parts can be put
together, and in which order. It takes the assembly apart on paper, the smallest part that comes
free first, comparing real meshes, and lists the way back: what to start with, then each part and
where it comes from. Parts that only come out together are listed as a small assembly to build
apart; a part that nothing frees is named with what holds it. **Explode** pulls everything apart;
click a step to see that one alone go in. The parts are not moved: **Back**, or selecting
anything, shows them where they belong. For each screw, set screw and nut from the library
it says how wide a straight tool, as long as you set, gets to it when it goes in; imported screws
are not recognised. Only straight moves are tried, two at most for each part (out of its hole, then
away): turning in, bending, snapping and cables are left to you. Parts modelled in each other,
such as a bushing in a wall without its hole, go along their mate, and the result lists them.

**Heat check** (Properties with nothing selected) works out how warm each component gets if the
circuit stays as it is, and with every motor and servo held still. The heat comes from the schematic,
so a block has to be linked to its part (block Properties, **Part**; library components that bring
a block already are). The part gets rid of it through its outside in still air; in a closed box, the
air inside warms up first. It names plastics that would soften: the component's own, what it is
mated to and the box, for the built-in plastics whose limit is known. Parts are coloured from cool to
hot. The figures lean to the hot side: heat that flows on into a bracket is not counted. They say
nothing about a chip inside its case, fans, or how long it takes to get there.

## The library

The Library tab lists:

- **Generators**: screws, nuts, washers, bearings, gears, pulleys, belts, springs, lead screws,
  profiles, batteries, connectors, enclosures, primitives; edit their parameters after insert.
  For pedals and other small electronics: potentiometers (the shaft turns on a ±150° mate that
  a binding can read), knobs, panel jacks (6.35 mm mono/stereo, DC), 3PDT/DPDT footswitches,
  a 9 V battery with snap leads, a circuit board with mounting holes and wire pads, a 5 mm LED,
  cable clips and zip ties. Panel parts mate behind a panel hole by their bushing; their lugs
  and pads are anchors to start cables from. Sizes are typical starting values: check the
  datasheet of the part you buy. **Euroboxes** (search "eurobox"): Euro stacking containers
  200 × 150 to 800 × 600 in the heights they are sold in, any height in Properties; mate one's
  Stacking seat to another's Rim to stack them.
- **Installed** and **My components**: packs you installed and components you saved
  (select parts, Edit › Save as Component…).
- **Online catalog**: electronic parts and boards from KiCad's libraries, and more. Press
  **Refresh** in the catalog bar (shown under All sources and Online catalog; the first time
  it asks before connecting), pick a card and download its pack; then drag it in like any
  other card (see Network below).
- **Schematic primitives**: every built-in schematic block.

Drag a card into the 3D view (it snaps onto a fitting anchor, else onto the surface under the
cursor, else the ground; R turns it, Alt skips snapping) or press Enter / Insert to place it in
the middle of the view. A component is inserted as one undo step and selected as a group;
double-click it to edit inside. **Install components from a file** accepts `.stvdpack` files;
packs not vouched for by the signed catalog are marked Unverified. When a newer version of a
placed component is installed or in the catalog, its Properties offer **Update** (keeps mates
to it) or, for a new major version, **Replace**.

## The schematic

Add blocks from the schematic toolbar (or the Library's primitives) and draw wires between
ports. Drag with the left button over empty canvas to select blocks with a box; the middle
or right button pans, the wheel zooms. Colours, line patterns and port shapes show the domain (electrical, mechanical,
fluid, light, data); a wire that cannot connect says why while you drag. A block's Properties
hold its parameters (type `4.7k`, `100n`, `10u`); a **black box** has your own ports,
parameters and behaviour written as expressions. Link a block to parts to show the
relation, and export the schematic as SVG or PNG (File › Export).

The **simulation** solves the steady state as you edit: readouts on blocks, current flow on
wires, an operating point per block, and findings (no ground, overloads, stalls) under
Results in the status bar. Gravity (Simulation settings) loads parts and joints.

**Will it work?** Three tools above the schematic answer that before you order parts:

- **Power budget**: what each battery and supply gives and each block uses, as set now and at
  worst (every powered motor and servo held still), with what goes wrong only then. Set a
  battery's capacity to see how long it lasts; the figure assumes the same current throughout.
- **Time run**: steps the circuit through time. A battery with a capacity discharges, and with
  a chemistry (Li-ion or lead-acid) its voltage falls as it does.
- **Sweep**: tries values of one or two parameters and marks each pass, marginal or fail, with
  the reason. It never changes the project; Export CSV saves the table.

A **Switching converter** block steps voltage down or up at an efficiency you set. Boards,
servos and drivers warn when their supply is under their minimum; where StudioVD has no
published figure the minimum is 0 (not set), so type it from your part's datasheet.

## Bindings

**Bind…** in a mate's, part's or block's Properties links the 3D model and the schematic:
a hinge angle drives a potentiometer, a part's weight a motor's torque, a contact a switch,
the distance and line of sight between two anchors a light sensor; block outputs light up
parts (glow, tint), draw arrows and labels, or show a commanded pose. In test mode the loop
runs live. Help › Examples builds small projects that show each kind. **Guitar pedal** puts
it together: a see-through enclosure with pots, knobs, jacks, a footswitch, an LED, a battery
and a board, wired with cables of set lengths (two through clips); in test mode, turning the
Volume knob dims or brightens the LED through the schematic.

## Projects

File › New, Open, Save (Ctrl+S), Save As. A project is one `.stvd` file holding the scene,
its geometry, textures and licences, so it opens on any machine without the library.
StudioVD autosaves in the background and offers recovery after a crash. Help › Project
Credits lists the licences of every component used; exports carry them too.

## Network

StudioVD works offline. It goes online only when you ask (Refresh the catalog, Download a
pack, Test connection) or, if you opt in, to look for catalog updates once a week. The first
time, it asks before connecting and names the hosts. **Edit › Network Settings** has Offline
mode, the proxy (system, none or manual), an extra trusted certificate for networks that
inspect TLS, a mirror address, and a connection test that says what fails. On a network
StudioVD cannot get through, download packs in a browser and use Install from file.

## Files and folders

- Library: Windows `%LOCALAPPDATA%\com.studiovd.desktop\library`, Linux
  `~/.local/share/com.studiovd.desktop/library`.
- Log: `…\com.studiovd.desktop\logs\studiovd.log` (Linux: `~/.local/share/com.studiovd.desktop/logs`).
- Settings that follow the machine (mouse preset, network) stay out of projects.
