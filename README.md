# Land Survey — offline GPS boundary survey for iPhone

A web app that runs in Safari, installs to the Home Screen and **works with no mobile network**.
Walk your land's corners, and it gives you the area (acres, ft², m², hectares, cents, guntas), every side's
length and bearing, a closure accuracy check, contours and a 3D terrain view, plus a professional **A4 survey
plan with coordinate schedules** (PDF), and **DXF (AutoCAD), CSV, KML, GPX and GeoJSON** exports.

---

## 1. Put it on GitHub Pages (one time, about 5 minutes)

1. Sign in at **github.com** (create a free account if you don't have one).
2. Top right **+ → New repository**. Name it `land-survey`, choose **Public**, click **Create repository**.
3. On the new repo page click **uploading an existing file**.
4. Drag in **everything inside** the `land-survey` folder (`index.html`, `sw.js`, `manifest.webmanifest`,
   and the `css`, `js`, `icons`, `vendor` folders), not the folder itself. Click **Commit changes**.
5. Go to **Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
6. Wait 1–2 minutes. Your app is at **`https://YOUR-USERNAME.github.io/land-survey/`**

> Your surveys are **never uploaded** anywhere. GitHub only holds the app's code; all survey data stays on your phone.

## 2. Install on the iPhone (while you have internet)

1. Open the address above in **Safari** (it must be Safari).
2. Tap **Share → Add to Home Screen → Add**.
3. Open **Land Survey from the Home Screen icon** (always use the icon from now on).
4. Allow location when asked. If you denied it: *Settings → Privacy & Security → Location Services → Safari Websites → While Using*, and turn **Precise Location** on.
5. Home screen of the app shows a **Ready for offline fieldwork** checklist. All items should be green.

## 3. Before going to a site with no network

1. In the app tap **Offline maps**. It opens straight at your current GPS position, on a satellite map with road and village names.
   (Or type a village / town name, or "lat, lon", in the search box.)
2. Scroll and zoom so the dashed box covers your land plus a little around it, then tap **Download this area**.
   The area is named automatically after the nearest village (or type your own name).
   Larger boxes download at slightly lower detail so the download stays manageable.
3. **Test it:** turn on **Airplane Mode** (keep Location Services on), open the app from the icon, and check your area's map appears.

## 4. In the field

1. **New survey** → fill in the details (they print on the plan) → choose **Corner by corner** → **Start survey**.
2. Wait for the **GPS ready** state (target ±20 m or better; without network the first fix can take 1–3 minutes).
   If the GPS stays weaker than that, tap **Continue with ±X m**. Also check iPhone **Settings → Privacy & Security →
   Location Services → Safari Websites → Precise Location** is ON.
3. Stand exactly on each corner, hold the phone flat over the mark, tap **Record corner**, and keep still until the ring completes.
   - **Mark now** records the corner instantly, from the last 5 seconds of readings, when the blue dot is right on your spot.
   - **Not on corner?** Can't stand on it (wall, tree, water)? Enter how far away the corner is and in which direction
     (point the phone at it and capture the compass direction, or tap N/NE/E…). The app moves that corner for you.
4. After the last corner tap **Finish**, then do the **closure check**: go back to corner A and record it again.
5. The result opens. Tap **View survey report (PDF)** → **Save as PDF / Print** → in the print preview pinch out, then **Share → Save to Files**.

### For the best accuracy
- Set **Settings → Display & Brightness → Auto-Lock → Never** during a survey (iPhone pauses GPS when the screen locks).
- In the app's **Settings**, use **60 seconds per corner** when accuracy matters most.
- Stand **away from trees, walls and vehicles**; hold the phone flat, screen up, at chest height.
- Always do the **closure check**. It's the proof of accuracy printed on the report.
- For an important parcel, survey it **twice** (different time of day) and compare the two areas.
- Realistic accuracy with an iPhone 11: about 3–20 m per corner depending on sky view. Taped side lengths fix most of the error. The report states the uncertainty honestly.
  For legal boundaries a licensed surveyor with RTK equipment is still required (the report says so).

### Corrections: measured vs corrected survey
On the result screen, **Corrections** improves the GPS area with what you know on the ground. The result, the report
and the exports show the **corrected** survey, and also the **as-measured (GPS only)** area and the difference.
- **Drag corners on the map**: line a corner up with a boundary stone or fence corner visible on the satellite image.
- **Corner offsets**: edit any corner's offset (distance + direction from where you stood).
- **Walked inside / outside**: if you walked e.g. 1.5 m inside a fence, enter 1.5 m and the whole boundary moves out by it.
- **Tape measurements and tally**: tick *I will measure the sides with a tape* on the New survey screen. After each corner
  the app asks for the tape length from the previous one (feet + inches or metres; long sides can be added in pieces).
  The last side, back to A, closes the tally. The app warns when tape and GPS differ a lot, lists sides still to tape,
  shows the gap at A, then moves the corners so every side has its taped length and the boundary closes.
  Everything can also be entered or changed on the result screen, including for surveys saved earlier.
- **Cross measurements**: side lengths alone do not fix the angles. A tape across the plot (two corners that are not
  neighbours) improves the area most.
- **Add or delete a corner**: tap *Edit* next to a corner on the result screen.

### Practice at home
Tick **Practice mode** on the New survey screen. A simulated GPS walks around a demo field so you can learn
the steps and see a sample report. Practice reports are watermarked *PRACTICE · SIMULATED GPS*.

### Rooms, trees and slopes (after the boundary)

Open the finished survey → **Add to the plan**. Choose a house, temple, washroom, well, tree, slope, road and so on.

- **Mark its corners first** (best for buildings, pools and lawns): mark each corner, starting with the front side, then choose
  what it is. The picture takes the size, direction and shape you marked. Tap it later to change the type or type exact tape sizes.
- **Place here:** move the map under the crosshair. **Use GPS:** stand there for 10 seconds.
  **Tape from 2 corners:** measure from two boundary corners. This is the most exact way for small buildings.
- **A tree that is not in the list:** choose **Other tree** and type its name, for example "Curry leaf tree". The app gives each new
  name a picture of its own (20 are kept ready), and the same name always gets the same picture, also on your other surveys.
- Then enter the size, the way the front faces, and a name. For a slope, enter the height drop to get the gradient.
- Objects appear on the plan (with an enlarged second sheet when it helps), in a numbered schedule, and in all exports.

To delete something, tap it on the map and tap the **bin**. When you draw a wall, fence, path or outline and the cross comes back near
the first point, the button changes to **Join to the first point and finish**. In the boundary survey, when you are back near corner A
the app offers **Finish: join** the last corner to A, so A is never marked twice.

The PDF shows the **location coordinates** of the plot on page 1 (its centre, or corner A when the centre falls outside the plot).
Tapping them opens the place in Google Maps. Every corner's latitude and longitude is in the station coordinate schedule.

### Curved sides
Record the corner where the bend begins, tap **Curve starts at …**, then record points along the bend (A1, A2, A3…), tap
**Curve ends at the next corner** and record that corner. Say whether the curve bends outwards or inwards. The app joins the points with
circular arcs, and the area is measured to the curve. On a finished survey, use **Edit** on a corner to turn its next side into a curve.

### Tape guide
After the survey, the **Tape guide** says which length to measure next and about how long it is, and shows it on the map. It asks only for the
few lines that fix the area best (to about 2% or better), fewer on large land. **Add the full check** asks for every side and some check
lines: use it for a plan you will submit, because a side that was not taped can be some feet out on the drawing. Lines go around buildings already
marked on the plan. If a line is blocked, tap **Can't measure this**. When lengths do not agree, the guide names the one to measure again.

- **Slopes:** pull the tape along the ground, then give the height difference or the slope in degrees (the phone can read it). This can
  also be done later under **Slope correction**.
- **Long lines:** **Guide me along it** leads you from corner to corner with GPS and says where to put a stick for each tape length.

### Where a building stands: distances to 2 sides
After the tape lengths of a building the app asks how far it is from the boundary. Measure straight across from its corners, square to
the boundary: two corners to the nearest side (a and b to C–D) and one corner to a second side (a to B–C). The two corners also show
which way the building stands, so it is moved and turned to the exact place. Distances to only one side are not accepted, because the
building could still slide along that side. The distances are drawn on the plan and listed in the PDF, and they still hold when the
boundary is corrected later. To change them, tap the building and then **Change distances to the boundary**.

If the distances are only for your own reference, untick **Show these distances on the plan and PDF** on that building, or untick the
box above the list **On this plan** for all of them. They stay saved and still hold the building in its place.

### Feet + inches or metres
Every window that asks for a length has a switch **Feet + inches / Metres** at the top. For 5 feet 6 inches type 5 in the first box and 6
in the second. Lengths already typed are converted when you switch.

### Grass

Choose **Grass, lawn** and the app asks whether to cover the **full boundary** or **only a part**. Full boundary grass stays under
the buildings, pools and trees. The app warns you when two buildings overlap.

### Houses, toilets and tanks: corners a, b, c, d

After the boundary, tap **Add a building** and say what it is. Then mark its corners. They get small letters **a, b, c, d**, so they are
never mixed up with the capital letters of the boundary. The app then asks for the tape length of each side. For a plain rectangle a–b
and b–c are enough; L-shapes and other forms have a line for every side. The drawing is corrected to the tape lengths, and lengths
that cannot meet are pointed out. If the walls are not square, tape across from corner to corner as well.

To add or change lengths later, tap the building and then **Enter tape lengths a, b, c**. A round tank or well can be taped across or
around. The letters and lengths are on the plan, and the PDF lists every side under **Measurements of the objects**.

### Whose land is next to yours

When the boundary is finished the app asks, side by side, what lies next to the land. A small drawing shows which side is meant. Enter
the owner's name and the plot or survey number, or choose road, stream, government land or forest. If one neighbour covers several
sides, choose the corner it goes up to. The names are written on the plan beside each side, and in the PDF as **Adjoining land** and
**Bounded by** (north, south, east, west). Tap a side under **Around the land** to change it.

The app works out from the compass which side is which, and the report says it in words: "North side of the property (A–B) belongs to
Pandu, Sy. No. 14." The names stand clear of the boundary line. To put one somewhere else, open **Add to the plan** and drag it on the
map; the PDF uses the same place. Tap a name to change it or to put it back to its automatic place.

### Pathway to the land, with steps

**Around the land → Add pathway.** The easiest way is to **walk it**: stand where the path meets the land, tap **Start walking**, and
walk to the house or road. Walking it the other way works too. The phone cannot feel stairs, so at the first step tap **Stairs start
here**, count the steps, and at the last one tap **Stairs end here**. Enter the number and whether you went down or up. If you marked no
stairs, the app asks once at the end. Lengths of paths and steps are always in feet and inches. The end near the land is joined to the boundary. You can also mark
the path on the picture and add steps by tape. If the path or trench runs off the main plan, the PDF gets a **Land and access plan**
that shows all of it.

Under thick trees GPS can be out by several metres. Drag the round handles to correct a bend.

### Raised edges, slopes and the 3D view

Under **Topography** the land stands as a block: satellite picture on the ground, cut earth at the sides, the boundary, buildings, trees and
the neighbours' names. Drag to turn it, pinch to zoom, **Full screen** for a large view. The PDF gets a **Topographic view** sheet; untick
**Add a sheet with the 3D view** above the report to leave it out.

The ground comes from a public elevation model with points many metres apart, so an edge of 1 or 2 feet between two fields is not in it, and GPS
cannot measure it either. Tap **Mark a raised edge or slope**, enter its height and width by tape, and mark it from end to end with a point at
every bend, or walk along it. If the height changes along the line, for example from 3 feet to 2 feet and then to nothing, choose **Changes along the
line, or fades to 0**: the app then asks for the height at each point, and a point left empty is worked out from the ones beside it. Then say whether the field is higher on one side. The edge is drawn on the plan with short strokes pointing
down, and stands up in the 3D view. Low edges are drawn higher than the rest so that they can be seen; the note under the view says how much.

### Land on several levels, joined blocks

Survey each part of the land as a survey of its own, for example the field, the lower yard and the house yard. Then tap **Join surveys into one
land** on the home page, tick the parts (up to 12), and say how many feet each lies above or below one place that you choose as zero. Under
**Topography** heights come from satellites; here they are the heights you measured. Blocks on the same level stay flat to each other, and between
different heights the 3D view draws a slope. **Survey one more block** adds another part at any time. **Add stairs** marks stairs from the top
step to the bottom step.

The report has a joined plan with the total area, one 3D view of everything, and then the sheets of every block, in one PDF.

### Sharing a link

**Share a link with 3D and report** makes a link that opens the 3D view and the full report in any browser. There is no server: the survey itself
is packed into the link, after the `#`, which browsers do not send to the website. Anyone who gets the link can open it, and it cannot be taken
back. Owner, survey numbers and neighbours can be left out. A link shows the survey as it was when the link was made.

### Water trench

**Around the land → Add water trench.** Choose the two corners it runs between, for example A to D, which way round, its width and
depth, whether it is outside, inside or on the line, and the way the water flows. If it runs on past a corner, tap **It goes on past D**
and mark the rest. A trench beside the boundary moves with it when corners are corrected. One that is away from the boundary can be
drawn or walked.

### Gate and the way in

In **Add to the plan** tap **Add a gate**: choose the side, measure from its first corner to the nearest gate pillar, and enter the
gate's width. Then tap **Add road or path to it** and mark points outwards from the gate. Enter the road's width if you measured it.
Gate and road are drawn to scale on the plan and listed in the PDF. When the boundary is corrected, they move with it.

### Land record and neighbours

**Edit details** also takes the khata or patta number, taluk, district, and what lies north, south, east and west. The PDF prints
only what you fill in.

### Fence or compound wall

Open the finished survey → **Calculate the fence** and choose the kind:

- **Barbed wire**, with cross wires and support pillars if wanted
- **Chain link** or welded mesh, with holding wires and barbed wire on top
- **Cement slabs**: grooved pillars with slabs slid between them. The gap between pillars is the length of a slab
- **Block wall**, with foundation, belt beams, pillars, plaster and paint
- **Metal sheet** on cross pipes

Every material is listed with its quantity and a box for its price, down to clips, cement, sand, digging and labour. Wire and mesh can
be shown in feet or metres and priced by kg, roll, metre or foot. A contractor's price for each foot or sq ft works too. Add your own
items, transport and GST. Different sides can have different fences, and **Compare all kinds of fence** shows them together. Gates
marked on the plan are used by themselves. Save it as a PDF or send it as text. **Make a quote (PDF)**
adds the customer, your name and phone, quote number, date, validity, advance and notes, and can show only the total. **Each side in detail** gives the boundary, gates,
one line of wire in metres, all lines, the number of pillars and the distance of every pillar from the corner; it is in the quote too. All of it is saved with the
survey. It is an estimate and is never printed on the survey. Ask an engineer about the foundation and steel of a wall.

### The PDF

**View survey report** → **Save PDF**. The app makes the PDF itself, so there is no web address on it. **Official copy** shows the final
boundary only. **Working copy** adds the accuracy figures, the GPS-only comparison and the tape tally, for your own records.

### Work on a computer

**Phone to computer** → **Send selected** (AirDrop, email, Drive). Open the same web address on the computer and
choose or drop the file. Send it back the same way; the app asks before replacing an older version.

### Updates

Tap the round-arrow button at the top of the Home screen. The app updates in place and keeps your surveys and maps.

## 5. Back up your surveys
Surveys live only on the phone. In **Settings → Export backup** save the backup file to Files / iCloud Drive regularly.
**Import backup** restores it (also onto a new phone).

## 6. Updating the app later
Change the files on GitHub, and also change `VERSION` at the top of `sw.js` (e.g. `v1.0.1`).
The phone picks up the new version the next time the app is opened with internet.

---

### What the survey report contains
- **Sheet 1, boundary plan** drawn to a standard scale (1:500, 1:1000, 1:2000…) on the UTM grid: grid ticks with
  eastings/northings, north arrow with grid/true north convergence, scale bar, a legend that explains every tree, building and line on the sheet (the drawing itself only carries their numbers), every line annotated with
  grid bearing (WCB) and ground distance, station labels, area, DEM contours, and an engineering title block
  (project, client, location, survey no., date, datum, projection, instrument, surveyed/checked by, signature).
- **Schedules**: station coordinates (lat/long in DMS and decimal, UTM E/N, elevation, interior angles with angle-sum
  check, 95% uncertainty, number of observations), boundary line schedule (grid & true bearings, ground distance in
  m and ft, grid distance), area statement in all units with 95% uncertainty, survey quality (method, accuracy, scatter,
  closure ratio, geometry check), terrain summary, and method notes.

### Technical notes (for engineers)
- Datum WGS 84; projection UTM (Krüger 6th-order series); distances and azimuths by Vincenty's inverse formula.
- Area by the coordinate (shoelace) method on a transverse Mercator projection centred on the parcel (k = 1), so it equals the ellipsoidal area.
- Each station is a weighted mean (w = 1/σ²) of all readings, with outliers rejected at 2.5× the median residual.
- Area uncertainty by first-order error propagation from per-station σ (device accuracy ÷ 1.515 per axis); walked tracks use a 25 m error-correlation length.
- Corrections: corner offsets (distance + compass bearing, σ = 5% of distance ⊕ 6° bearing), manual placement on imagery (σ = 2 m), mitred parallel boundary offset, then weighted least squares (Gauss–Newton) of station coordinates with GNSS positions and taped lengths (σ = 3 cm + 1:2000). Corrected area σ from the adjusted covariance matrix (gᵀCg).
- Elevations and contours from Terrain Tiles (AWS Open Data: SRTM, NED, etc.), indicative only.
- Imagery © Esri, Maxar, Earthstar Geographics. Map library: Leaflet (BSD-2).
