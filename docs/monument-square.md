# Monument Square

**NineFold app · Expanded world and design notes**

A friend calls out “Last corner!” from the pyramid. You set your job to **Fill storage → Chiseled block** and watch your builder walk to the clay pit. While you chat, your builder carries the clay to the kiln, then takes the hardened block to the chisel bench. Your friend takes it from shared storage and sets it in the last corner. Everyone sees the new tier open. When you leave, your recap credits you for making the block and your friend for placing it.

## Play the NineFold version

After an administrator grants **Monument Square**, open it in the App store or at `/modules/monument-square`. Choose **Enter square**. Everyone starts with the same empty sites and depots in a new world. Existing worlds resume where the group left off. Choose **Pyramid → Make & place → Auto** to make the first chiseled corner. A new builder starts with a roughly 100-second walk to the clay pit. Open **Skills** to see all 15 skills, current times and the steps or metres to the next level. [Setup and test commands](../README.md#run-locally)

### Walking, carrying and scale

Each tile is 1 m². Its isometric diamond is 64 units wide and 32 high. One edge is a step of 32 across and 16 up or down. Double the vertical offset before measuring ground distance, then divide by 32√2 to get metres. This scale applies to both building grids and the terrain. The builder’s feet and shadow fit in one diamond. The map now spans 22,400 × 12,800 drawing units. Use **World map** to find the distant harvesting sites or **Follow** to see a builder at work.

| Level | Metres in that skill | Speed | Strength |
| --- | ---: | ---: | ---: |
| 1 | 0 | 3 m/s | 1 item |
| 2 | 500 | 3.31 m/s | 2 items |
| 50 | 212,660 | 18 m/s | 31 items |
| 99 | 809,480 | 33 m/s | 61 items |

Each skill starts at level 1 and caps at 99. With `n = level − 1`, each movement skill needs `500n + 80n(n − 1)` total metres. Speed adds `30n / 98` m/s and strength adds `60n / 98` slots, rounded to the nearest whole slot. Some strength levels keep the same capacity.

Empty trips train speed. Loaded trips train strength once per metre regardless of load size. Speed applies to both kinds of trip. The server credits distance on arrival or interruption, excluding time paused. Movement gives no score. The next journey uses the new speed and the next order cycle uses the new capacity.

Walking, digging, mining, chopping, sawing, heating, chiseling, stacking and installation have distinct motion cues. Peers see the same work state. Pausing stops animation. Reduced motion keeps the tools visible without movement.

The existing world keeps its stock, construction, skills and scores. On first access after the expansion an active old-map route ends at the plaza and returns its cargo. No new D1 migration is needed. The standalone design study retains the original scale and one-item limit.

### Raw storage and logistics

![Loaded kei truck facing eight compass directions](monument-square-truck.png)

Clay, ore, sand and wood each have an outer depot beside their source and a separate central bin at the loading yard. The numbers in the Logistics panel read **outer → central**. Each outer and central bin targets 400 units per material, including processed materials and timber products. Existing raw stock stays central. The new outer counts start at zero in the existing world record.

- **Single step** gathering fills the nearby outer depot. Single-step processing at the kiln, drying racks, sawmill or smelter consumes central stock. Full production chains can still take their own harvest directly to the workshop.
- **Logistics → Haul to center** equips a compact cab-over kei truck for the chosen resource. It drives at twice the builder’s current speed and carries four times their capacity, from 4 to 244 units. Driving earns no walking practice. Other players see the truck turn in eight directions and see the load in the bed.
- On arrival, the truck picks up the smaller of available stock, free central space and its capacity. It spends one five-second tick unloading, checks space again and returns any excess to the source. Each successful delivery earns one point and logs one iteration with the delivered quantity. The truck waits and retries automatically if the source is empty or the central bin is full.
- Pausing keeps the load. **Stop & store** deposits all carried items immediately, including partially processed batches. A private confirmation lists the quantity, material and destination of each deposit. Stopping or disconnecting past the grace period returns undelivered freight to the source. Cancelled harvests also return raw pieces to the source. Returns may temporarily exceed the storage target so no materials are lost.

### Implementation

- **Movement and work.** Tap a road or focus the map and use arrow keys or WASD. Off-road destinations snap to the nearest connected road. A job takes control of the avatar until stopped. Use the site buttons to inspect the active layer and the online count to see other builders. The first release uses the order panel for coordination. Tapping a building for suggested orders and a full contributor directory remain design ideas.
- **Multiplayer.** The Worker processes each account's due work when it receives a request. The browser asks for updates every 2.5 seconds while visible, at action deadlines and every 10 seconds while hidden if the browser allows. The client animates between updates. This version targets a small playtest group. Measure poll traffic and D1 costs before expanding access.
- **Shared state.** Migration `0011_monument_square.sql` adds a single world, a builder record per account, work events, receipts, chat and reports. The server stores a cursor per material on the current layer. All earlier cells of that material are occupied, so even the widest tier needs only two cursors. The browser reconstructs the surface from the blueprint. Each change uses a conditional revision update and a fresh writer ID in one D1 batch. The first valid write wins a tie. A conflicting request reloads the committed state and checks the action again.
- **Work history.** A completed step records its session, sequence, job, iteration, mode, site, time, materials, target coordinates where applicable, points and whether it finished a run. A stopped chain retains its partial history. A scaffold section uses its destination layer as its shared iteration number. Practice is saved at each success. The session summary and lifetime score are saved together on close. The leaderboard shows the top ten posted totals among current members.
- **Disconnects.** A connected tab keeps one session alive for the account. Rejoining within 60 seconds resumes the route and settles elapsed steps. After that gap the server closes at the last confirmed activity and awards no further work. The next request for that account or a scheduled sweep every 15 minutes settles abandoned sessions. The sweep handles up to eight per invocation. End the session explicitly for immediate posting.
- **Chat.** The feed shows the latest 50 messages from the past 24 hours. Messages allow 160 characters and a 1.5-second interval. Tap another name to mute for this page visit or report a message. Administrators with game access see flags in the feed and can remove messages. The scheduled sweep deletes expired messages and their reports.

### Original design study

The illustrations and the two sample routes below show a later stage of construction. The standalone study uses a simulated clock. Persistent skills, live members and server scoring belong to the NineFold app.

![Phone layout with the shared plaza, the first route to the stick depot and the next scaffold requirement.](monument-square-mobile.png)

[See the desktop layout](monument-square.png)

[Open the interactive study](monument-square.html) by downloading the HTML file and opening it in a browser. It uses sample players and local state. Start the selected job and open Global chat during the walk. Use **Tick** to advance five seconds or **Next step** to finish the current walk or action. The study starts partway through both monuments, with the next scaffold section missing at each one. **Stop job** frees the avatar to roam or choose another order. Reload to reset. No NineFold account or build is needed for the study.

## Start on a phone

1. **Look around.** The top bar shows the session score. The world below shows both monuments, the orange builder and the next destination. Tap open ground to walk while off duty.
2. **Choose work.** In **Work orders**, tap Pyramid, Skyscraper or Timber, choose an automation mode and tap a material. Preview the route, first travel time, remaining cells and shared stock. Each monument button shows its completion percentage.
3. **Start once.** The avatar follows the job automatically. A dotted path leads to the destination. The strip below the map shows where the builder is going, time left, carried material and the next action. On arrival the strip counts down the work step. Pause or stop without opening another screen.
4. **Chat on the move.** Switch to **Global chat** in the same space as the order picker. Keep the map and job controls visible whenever the keyboard permits. Scroll the composer into view above the keyboard. Dismissing chat leaves work uninterrupted.
5. **Leave.** Tap **Session** to review work in a bottom sheet. End the session to post the score. Closing the sheet resumes the same route.

Design for a 320-pixel-wide screen first. Use one column, 44-pixel or larger touch targets, safe-area padding and vertical scrolling at enlarged text sizes. Keep movement and work available without hover or drag. On wide screens, show the order panel alongside the map and keep chat open below the map.

### Full screen and exploration

Tap **Full screen** to fill the display. On browsers that decline native fullscreen, the map fills the available page. The bottom strip shows the current task and timer. Tap **Controls** to open work orders, chat or the session receipt. **Hide controls** returns to the map. **Exit full screen** restores the regular layout without interrupting the job.

Drag to pan, use + and − to zoom, or use the location picker to inspect a station. **World map** frames the whole region. **Follow** centers the camera on the avatar. Moving the camera costs no ticks and never moves the avatar. Tap a road to walk when off duty.

## One square for everyone

Everyone with the **Monument Square** app grant enters the same persistent isometric world. Use the location picker to frame either monument. The pyramid rises on the west side, the skyscraper on the east. A central avenue connects the two sites with the workshops and the outlying resource areas. The 22,400 × 12,800 map uses projected drawing coordinates. Each monument has its own construction grid.

![Regional overview with the two building sites, separated gathering areas and southern workshop row.](monument-square-world.png)

| Location | Visual landmarks | Supply |
| --- | --- | --- |
| Cedar grove, northwest | Conifer clearing, stumps, axe and cut logs | Wood for the sawmill southwest of the plaza |
| Redbank clay pit, north | Stepped red earth, reeds, a shallow pool and stacks of wet clay | Clay for both monuments |
| Iron hollow, northeast | Braced tunnel, lamp, mine rails and ore cart | Ore for the smelter |
| Sunwash sand bank, southeast | Dunes, tidal shallows and breaking waves | Sand for the smelter |

The southern workshops include separate wood, plank and stick depots alongside the sawmill. Farther east are the kiln, chisel bench, block depot, drying racks and smelter. Work orders are available from any location. Accepting one sends the builder along the connecting roads.

- **Roam.** When unassigned, tap or click open ground to walk there, or use the arrow keys or WASD. During a job, the order controls the avatar, including while paused or waiting. Block manual movement on every device until the job stops. Route around structures and let people pass through one another. Fade any structure hiding the local avatar. Pan, zoom or recenter without moving. Travel between stations takes time and counts toward the duration of a job.
- **Talk.** Send a message once. Everyone in the app can read it in **Global**. Anyone who can see the speaker also sees a bubble above their avatar for six seconds. Keep the latest bubble per speaker, truncate long bubbles and show the full text in the feed. A speech bubble has the same audience as Global. Make that clear at the composer.
- **Coordinate.** Tap a monument to see its current layer, remaining materials, stock and who is working on each step. A request such as “2 glass needed · 0 in storage” offers **Make glass**. The player chooses whether to change jobs. Announce a finished layer once in Global.
- **Linger.** Join without choosing a job, pause to watch a placement, or stay after construction finishes. There is no penalty for social time. Completed monuments remain landmarks with a contributor register. The first design has no automatic world reset.

### Loads above each avatar

![A builder carrying one plank above their helmet with the chat bubble above the plank.](monument-square-carry.png)

Each builder starts with one slot and can reach 61. The overhead display shows individual pieces up to five, then groups larger loads by material with counts. Bubbles appear above the load.

- Automated chains gather a batch of compatible pieces, process each unit individually at each station, then place or deposit them one by one. Each unit has its own iteration and score.
- A depot pickup takes at most the available stock, capacity and compatible cells on this layer. Storage orders also respect free bin space when planned.
- On a lost placement race, stop or session close, all unused items return to their respective bins once. Scaffolding always needs a stick followed by a plank on separate trips. Single-step orders still work directly with the station bin.

## One unit fills one cell

Every buildable position has a monument, layer, row, column and required material. One completed unit occupies that entire position. A small-brick unit represents a full section of masonry. A glass unit represents a fitted pane. A beam unit represents one section of frame. There are no fractional cells, multi-cell beams or extra mortar costs.

Each arrow below is a one-for-one conversion. A gathering step creates one raw unit. A successful placement consumes the finished unit.

| Site | Production route | Destination |
| --- | --- | --- |
| Pyramid | Gather clay → harden in kiln → square block | Interior |
| Pyramid | Gather clay → harden in kiln → square block → chisel | Outer edge, corners and cap |
| Skyscraper | Mine ore → smelt into a metal beam | Frame |
| Skyscraper | Gather sand → smelt into glass | Windows |
| Skyscraper | Gather clay → dry on racks → small bricks | Masonry |

The kiln produces a hardened brick called a **square block**. Chiseling consumes that block. The drying racks turn the same raw clay into a different product. A square block cannot substitute for small bricks. The smelter recipe follows the chosen input. Stations support concurrent workers.

### Monument blueprints

| Monument | Base | Layers | Required pieces | Total cells |
| --- | ---: | ---: | --- | ---: |
| Pyramid | 150 × 150 | 75 | 551,300 square and 22,500 chiseled | 573,800 |
| Skyscraper | 35 × 35 | 48 | 11,760 beams, 28,224 small-brick units and 18,816 panes | 58,800 |

**Pyramid.** Inset each tier one tile on all four sides. The widths run from 150 to 148, 146 and so on down to 2. A tier of width n has 4n − 4 chiseled edge pieces and (n − 2)² square interior pieces. Orient each carved face outward. The even base gives a 2 × 2 summit of four chiseled blocks.

**Skyscraper.** The tower has 48 floors. Existing 12-floor worlds keep all progress and gain 36 additional floors on load. A finished 12th floor opens floor 13, which needs a new scaffold section. Repeat this five-tile pattern seven times in each direction per floor. The 49 sections together require 245 beams, 588 small-brick units and 392 panes on each floor. Complete all beams first, then allow bricks and glass in either order.

```text
B G M G B     B = beam
G M M M G     G = glass
M M B M M     M = small bricks
G M M M G
B G M G B
```

Only a complete layer unlocks the one above. Automatic placement picks a compatible unfilled cell in row and column order. Show its coordinates, material and access status. The study draws completed layers as exterior surfaces and keeps a cell map only for the current layer. Even the widest pyramid tier needs only 22,500 occupancy bytes. The camera zooms out farther for the pyramid.

### Sawmill and depots

| Material | Production | Storage |
| --- | --- | --- |
| Wood | Chop one unit at Cedar grove | Wood depot |
| Planks | One wood → sawmill → one plank | Plank depot |
| Sticks | One plank → sawmill → one stick | Stick depot |

**Timber → Fill storage** repeats the complete recipe from the grove and walks the output to the chosen depot. **Timber → Single step** keeps a worker at the grove or sawmill, processing one item at a time through the station's linked inventory. Both modes feed the same three shared stock counts. Making a stick consumes a plank. A complete scaffold section from raw resources therefore costs two wood.

### How builders reach every block

The ground layer is accessible from the road. Each higher layer needs a continuous staircase of scaffold sections up the front edge. The pyramid's staircase steps inward with each tier. The tower's rises vertically. No crane is needed.

1. Select the next legal cell and check the route **before** collecting its building material. Use the existing staircase whenever it reaches the required level.
2. If a link is missing, collect **one stick** at the stick depot. Walk to the highest accessible landing and fit the support in one work tick. The unfinished section cannot be crossed.
3. Fetch **one plank** at the plank depot. Return to the support and install the deck in one work tick. The completed section opens to all builders. Repeat for any additional missing height.
4. If either depot is empty, the same builder automatically makes the missing piece. Use existing intermediate stock first, then gather wood and visit the mill if necessary. The builder carries the piece straight to the landing. A paused or stopped job leaves installed supports intact.
5. Resume the selected construction order. Bring the finished material up the staircase, then cross the completed supporting layer along a row and a column to the target. An installed block has a walkable top. Every empty cell has solid ground or a fully completed floor below. This rule keeps even the last interior cell accessible. Charge travel for the climb, crossing and return trip. Install only after arrival.

One shared section per rise means **74 sections for the pyramid and 47 for the tower** from bare ground. That costs 121 sticks and 121 additional planks, or 242 wood. Scaffolding occupies its own external space and contributes zero monument cells.

In the shared implementation, identify each section by monument and destination layer. Commit an installation only if the previous state still matches (missing → support → complete). If two builders race, the second keeps or returns the unused material and recalculates the route. Recheck access after reconnecting and before placement. Never consume a second piece for an already installed part.

## Job skills

Each builder keeps a separate skill for each kind of work. Every successful work step adds one practice point to its skill, including steps inside an automated chain. Making and placing a chiseled block gives one point each for gathering clay, hardening, chiseling and placing. Both monuments share the same clay and placement skills. Fitting sticks and laying planks both train scaffolding. Sawing planks and cutting sticks are separate skills, as are smelting beams and smelting glass.

The maximum bonus for each skill is 15 times its previous gain above level 1. The old maximums added 100% work rate, 2 m/s and four slots. Each of the 98 promotions adds an equal share of the new bonus. Existing players keep all practice and levels are recalculated from those totals.

For each work skill, `n = level − 1` requires `5n²` successful steps in total. Work rate is `1 + 15n / 98` times the starting rate. Divide five seconds by this multiplier to get the step time.

| Skill level | Completed steps in this skill | Time per step |
| ---: | ---: | ---: |
| 1 | 0 | 5 s |
| 2 | 5 | 4.336 s |
| 50 | 12,005 | 0.588 s |
| 99 | 48,020 | 0.3125 s |

The server records practice immediately. The next step uses the new duration. A paused or interrupted step never earns partial credit. Each skill keeps its level and practice count across sessions and devices. The work panel shows the current skill and its next milestone. The skill list shows all levels and times.

Travel trains movement skills. Pickups, deliveries, waiting and failed attempts earn no practice. Material costs and points per completed step stay the same. The session score still posts when play ends. The timing examples below assume level 1.

## Idle work

One account runs **one job at a time** across both monuments and all devices. One avatar performs the work in person. It must reach the right station before a work tick can start. Choose a site, a mode and a material or step. Start the order to repeat it until stopped or the monument is complete. Show the next action, its countdown, the item being handled and any reason for waiting.

| Mode | What repeats | Example |
| --- | --- | --- |
| Single step | Walk to one station and stay there. Gather into outer storage, or convert one central input into one stocked output per work tick. | Mine ore only. Harden clay only. Chisel stored square blocks only. |
| Make & place | Choose a legal target and run the entire route from gathering through placement. Carry intermediate items directly to the next step. | Select Auto for the next legal cell, or limit work to a material such as glass. Only chisel for C. |
| Fill storage | Run the chosen recipe from its raw source and deposit the finished unit in the final station’s output bin. | Make square blocks, chiseled blocks, beams, small bricks or glass. |
| Haul to center | Drive one resource from its gathering site to central storage. | Supply ore for the smelter. |
| Build from storage | Walk to the depot, collect a compatible load, walk to the monument and place each unit. Return to the depot for each new load. | Use any compatible stock, or fit only glass. |

### Walking and work ticks

A job follows **walk → work → carry → walk → work**. Each action has a physical destination. Dig clay at the pit, harden at the kiln, chisel at the bench, dry at the racks, collect ore at the mine or sand at the bank, and smelt at the smelter. Follow the scaffold to the chosen cell before placing. Station bins and the depot share one inventory. A production job can deposit into its local bin. A builder using stock collects the piece at the depot.

**Pace.** Work starts at five seconds per unit and speeds up with each level. The server times walks by route length and current speed. Zoom and screen size have no effect.

**First chiseled block in the study.** The pyramid opens at tier 33 with access up to tier 32. The builder visits the stick depot, fits the support, fetches a plank and lays the deck. It then gathers clay, hardens it, chisels it and places the block. The test route takes 40 travel ticks and six work ticks, or **3 minutes 50 seconds**. The next block on this tier reuses the staircase. A specialist repeating **Harden clay** stays at the kiln and can finish a block every five seconds while inputs and space last.

**Pause, stop and wait.** Pause freezes the route or work countdown and keeps the item in hand. Resume continues from that position. Stop cancels unfinished work, returns the carried item to shared stock once and releases the avatar on the spot. A new job starts there. A missing input, locked phase or full bin shows the reason for waiting. Keep the assignment and retry when conditions change. A finished monument ends the job. Reconnecting must restore the route and elapsed time without duplicating a pickup or skipping a leg.

**Stock limits.** Show raw clay, ore and sand together, then separate finished bins for each site. The game targets 400 units per bin. The standalone design study retains its original 20-unit bins. Repeating production for storage waits at the target. Treat it as a soft limit so returned items are never lost. Direct production can pass through a full intermediate bin. Stop producing a finished material for storage when stock already covers every remaining use, including future layers. Keep square blocks available as inputs for unfinished chiseled demand.

**Shared work.** Resolve one tick against the same authoritative world for all players. Rotate priority on ties. At depot pickup, atomically move one item from available stock into the builder’s hands. At placement, recheck the target and consume the carried piece, fill the cell, credit the step and advance the layer together. If a target was taken during travel, find another legal match at the site or return the item once. If two people want the last beam, exactly one collects it. The other can try the next valid stocked cell or wait. Never allow negative inventory, duplicate placement credit or indefinite cell reservations.

## Session score and job history

A play session starts when a member enters the square. Opening a second tab rejoins it. A member can see pending work while playing. **End session** posts the score and shows the recap. The NineFold sign-in can remain active.

- Track every completed step, even inside a longer automatic job. Also count completed job iterations. Filling a chiseled bin takes three work ticks plus travel and gives three step records and one finished job iteration. Fitting the stick and laying the plank each earn one work point. The pair completes one scaffold iteration, separate from the construction iteration. Walking, pickup and delivery earn no points. The iteration adds no bonus.
- Give **one point per successful work step** as the initial balance. Show travel time separately. Stationary specialists can earn more points per minute than builders who travel, so compare those roles in the playtest. Waiting, movement, chat, input selection and failed placement attempts earn zero. Count progress toward a monument only on placement.
- Record the account, play session, sequence, server tick, job, iteration number, mode, action, input, output, site, target cell when applicable and points. Link all steps of a chain to its iteration. Keep partial iterations identifiable. Derive job counts and totals from these records. Never accept a client score.
- On close, stop new work, settle completed steps, return carried items and post the session total to the member's cumulative score once. Deduplicate steps by session and sequence and score postings by session. A retry returns the same receipt. Show personal job counts, steps, placements, session points and new total. The public contributor register shows closed totals by display name.
- As a proposed disconnect rule, maintain one presence lease across devices. If the last connection disappears, suspend work at the last confirmed connection heartbeat and allow 60 seconds to rejoin. Expiry closes the session at its last confirmed tick. Recover abandoned sessions on the next server sweep or access, even if a browser never sends a close event. Sign-out or loss of app access ends participation. No offline production in this draft.

### Example receipt with scaffolding already in place

| Job | Finished iterations | Completed steps | Placed | Points |
| --- | ---: | --- | ---: | ---: |
| Fill chiseled storage | 2 | 2 gather, 2 harden, 2 chisel | 0 | 6 |
| Build from storage | 1 | 1 place | 1 | 1 |
| Make & place glass, left after smelting | 0 | 1 gather, 1 smelt | 0 | 2 |
| **Session** | **3** | **9 steps** | **1** | **9** |

The unplaced glass goes to storage. A previous total of 41 becomes 50. Refreshing the receipt still shows 50. The placed block was visible to everyone as soon as it landed.

## NineFold fit

Proposed app key `monument-square`, entry `/modules/monument-square`. Use the existing App store, Home shortcut, theme, menu and administrator grant flow. Show a short first-visit notice before joining. Explain who sees the member's display name, avatar, position, current task, chat and published contributions. Use a game nickname fallback when there is no display name. Keep account IDs and detailed receipts out of public views.

This is a common space with write access through game actions. It needs its own membership rules. The platform's **Shared apps** approvals concern viewing another person's private records. Neither permission should give access to the other. Check the current NineFold session, app grant and request origin for actions. Revalidate ongoing connections and active jobs on revocation. Keep all other apps' data out of the game.

| Phone | Desktop |
| --- | --- |
| Keep the map above the job strip. Swap Work orders and Global chat below it. Open Session in a bottom sheet. | Keep the world beside a work panel with a docked chat feed. Allow keyboard movement when unassigned and text controls are unfocused. |
| Offer a site picker, recenter, large tap targets and a readable current-layer list. | Offer the same site picker and list, hover details, keyboard focus and Enter to confirm. |

Use 44-pixel primary targets, high contrast, visible focus, reduced motion and bubble visibility controls. Provide a text alternative for job state and layer changes. Limit chat length and frequency, render plain text, and offer mute, report and moderator removal. Before launch, set retention rules for chat, reports and individual work records, explain them in NineFold's privacy notice and test revocation.

For an implementation review, start with the existing TypeScript Worker and D1 constraints. The server owns time, stock, scores and cells. Keep transient motion separate from durable work records. Measure an active group's presence, chat traffic and writes before choosing live delivery or scheduling infrastructure. A five-second work tick must never make walking or messages wait five seconds.

## First playtest

1. Join with two granted accounts and a third without access. Verify only the first two see the same sites and chat. Revoke one grant during play.
2. On a phone, start a chiseled route. Chat in transit and verify one moving bubble and one feed entry. Tap the ground during the walk, work and pause. The route must stay intact. Stop and confirm free walking resumes. For the original 46-tick example with scaffolding, use the standalone study.
3. Run a complete pyramid chain on an interior cell and an edge. Verify exactly one extra step for the edge. Complete the cap and check the totals.
4. Fill all three skyscraper bins. Check that glass waits for the frame. Let two builders compete for the last pane and verify a single debit, cell and credit.
5. Switch jobs with clay in hand, exhaust stock, replenish it from another account, and resume. Check conservation of items and no points for waiting.
6. Check a narrow phone, an open keyboard, enlarged text, reduced motion and a desktop. Keep chat, work controls and the session receipt reachable.
7. Empty all three timber depots. Assign a builder. Verify it makes a stick and a separate plank from two wood, in order, and uses the completed section for the next placement. Stop after fitting a stick and verify the next builder continues with a plank.
8. Check native fullscreen and the viewport fallback. Pan from grove to shoreline, zoom, switch between chat and work, then follow the avatar. Verify that neither the timer nor position resets.
9. Follow a loaded builder up the scaffold. Verify the full load over the helmet and a chat bubble above it. Pause, resume, install the piece and confirm the slot empties. Stop mid-trip and verify every remaining item returns to stock.
10. Complete five clay gathers. Check that the sixth takes about 4.34 seconds, ore stays at five seconds and walking speed is unchanged. End the session and verify the skill survives rejoining.
11. Reproduce the receipt above. Close in two tabs, retry after a lost response and simulate a phone going offline. Verify one score posting and no extra ticks.

**Decisions to test with players.** Is five seconds comfortable for a conversation? Does the group want work to continue after leaving? Once both monuments are finished, should everyone keep the finished square indefinitely or vote to start a new build while preserving the previous record?
