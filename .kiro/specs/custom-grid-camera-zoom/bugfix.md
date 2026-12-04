# Bugfix Requirements Document

## Introduction

Since the grid size became adjustable (8 to 32 cells per side, columns and rows set independently), the built-in camera backs off too far for grid sizes other than 16x16. The grid looks small and much of the frame is empty. The user reported it as "when using a custom grid, the camera zooms out too aggressively" and confirmed it happens at all sizes other than 16x16, in both the 3D Tilt and 2D Top views.

Today the camera distance depends only on the grid's longer side, scaled from the 16x16 framing. That has three visible effects:

- A rectangular grid is framed as if it were square. In a landscape frame, a grid with more columns than rows has its columns fitted to the frame's height, so most of the frame stays empty. A portrait frame does the same to a grid with more rows than columns.
- The empty band between the grid's edge and the frame's edge grows with the grid. At 32 cells it is twice as wide as at 16.
- The frame's shape (aspect ratio) never changes the camera distance.

The user chose this target behaviour: frame each axis by its own size and use the frame's shape; keep the 16x16 empty band (not a wider one) beside any side longer than 16 cells; never put the camera further away than it is today. Sides of 16 cells or fewer keep today's band, so a grid such as 8x8 looks exactly as it does now.

Terms used below:

- **Frame**: the area the altar is drawn into. This is the whole canvas, or the altar viewport rect while one is set. Its shape is its aspect ratio (width / height). Landscape means wider than tall, portrait means taller than wide.
- **Columns and rows**: a grid written W x H has W columns, which run across the screen, and H rows, which run up the screen (into the scene in 3D Tilt). Both views keep this orientation.
- **Visible half-width and visible half-height**: half the world distance the frame shows across and up, measured at the point the camera aims at, perpendicular to the view direction. One world unit is one cell.
- **Reference half-extent B**: the visible half-height of today's 16x16 framing in a square or landscape frame. B is 11.05 in 3D Tilt and 11.4 in 2D Top.
- **Reference margin**: B - 8, the empty band per side at 16x16. It is 3.05 cells in 3D Tilt and 3.4 cells in 2D Top.
- **Axis target r(n)** for a side of n cells: B * n / 16 when n is 16 or less (today's scaled band), and B + (n - 16) / 2 when n is above 16 (half the side plus the reference margin). r(16) = B in both cases.
- **Today's framing**: the built-in camera framing on `origin/main` at commit `dcb4ad8`, where the visible extent is B * max(columns, rows) / 16.

Share of the frame the grid fills in a 16:9 frame with the 3D Tilt view, computed from the camera maths:

| Grid | Today | After the fix |
|---|---|---|
| 16x16 | 45% wide, 62% high | unchanged |
| 8x8 | 45% wide, 62% high | unchanged |
| 32x32 | 45% wide, 62% high | about 54% wide, 72% high |
| 32x16 | 43% wide, 31% high | about 90% wide, 62% high |
| 16x8 | 43% wide, 31% high | about 79% wide, 55% high |
| 32x8 | 41% wide, 15% high | about 88% wide, 32% high |
| 8x32 | 11% wide, 62% high | about 13% wide, 72% high |

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the frame is landscape and the grid has more columns than rows THEN the system sets the camera distance as if the grid were square, fitting the columns against the frame's height and leaving the frame's extra width unused (3D Tilt in a 16:9 frame: 32x8 fills 41% of the width and 15% of the height, and 16x8 fills 43% and 31%)

1.2 WHEN the frame is portrait and the grid has more rows than columns THEN the system sets the camera distance as if the grid were square, fitting the rows against the frame's width and leaving the frame's extra height unused (3D Tilt at aspect 0.6: 8x32 fills 20% of the width and 37% of the height)

1.3 WHEN the grid has more than 16 columns or more than 16 rows THEN the system widens the empty band beside that side in proportion to the grid instead of keeping the 16x16 band (3D Tilt: 3.05 cells per side at 16, 4.6 at 24 and 6.1 at 32; 2D Top: 3.4 at 16 and 6.8 at 32), so a 32x32 grid fills 62% of a 16:9 frame's height in 3D Tilt instead of about 72%

### Expected Behavior (Correct)

2.1 WHEN the frame is landscape and the grid has more columns than rows THEN the system SHALL move the camera in until the visible half-width reaches r(columns) or the visible half-height reaches r(rows), whichever happens first, so the frame's width is used (3D Tilt in a 16:9 frame: 32x8 fills about 88% of the width, and 16x8 about 79%)

2.2 WHEN the frame is portrait and the grid has more rows than columns THEN the system SHALL move the camera in until the visible half-height reaches r(rows) or the visible half-width reaches r(columns), whichever happens first, so the frame's height is used (3D Tilt at aspect 0.6: 8x32 fills about 74% of the height)

2.3 WHEN the grid has more than 16 columns or more than 16 rows THEN the system SHALL use r(n) = B + (n - 16) / 2 as that side's target, so the empty band beside it stays at the reference margin (3.05 cells in 3D Tilt, 3.4 cells in 2D Top) at every size up to 32 (3D Tilt in a 16:9 frame: 32x32 fills about 72% of the height)

2.4 WHEN any grid from 8 to 32 cells per side is shown in any frame shape and either view THEN the system SHALL place the built-in camera at the closest distance where the visible half-width is at least r(columns), the visible half-height is at least r(rows), and every tile is inside the frame (see 3.4), and that distance SHALL never be greater than today's framing for the same grid size, view and frame shape

2.5 WHEN the frame changes shape while the built-in camera is in use (window resize, or an altar viewport being set, changed or cleared) THEN the system SHALL recompute the framing in 2.4 for the new shape

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the grid is 16x16 THEN the system SHALL CONTINUE TO use exactly today's framing in both views and at every frame shape, with the same camera position, aim point, field of view and visible extents

3.2 WHEN both sides are 16 cells or fewer and the grid's longer side does not run along the frame's longer direction (a square grid in any frame, any grid in a square frame, a grid with more rows than columns in a landscape frame, or a grid with more columns than rows in a portrait frame; for example 8x8 in any frame, or 8x16 in a 16:9 frame) THEN the system SHALL CONTINUE TO use exactly today's framing

3.3 WHEN the built-in camera frames a grid of any size THEN the system SHALL CONTINUE TO use today's viewing angle and lens (3D Tilt looks down 30 degrees from vertical with a 34 degree base field of view, 2D Top looks straight down with a 14 degree base field of view, and portrait frames widen the vertical field of view as they do today), keep the camera centred on the grid left to right, and keep the 3D Tilt aim point's offset toward the near edge in the same ratio to the camera distance as at 16x16, so only the camera's distance changes

3.4 WHEN any grid from 8 to 32 cells per side is shown in any frame shape and either view THEN the system SHALL CONTINUE TO keep every tile inside the frame, including the near corner tiles in 3D Tilt that perspective draws larger; this holds in narrow portrait frames, where the axis targets alone would push the near corners of a deep, narrow grid past the frame edge (for example 11x32 at aspect 0.4 by about 5% of the half-width), so the camera stays back far enough to prevent it

3.5 WHEN the user paints, erases or places a critter by clicking or dragging on the grid at any size, view and frame shape THEN the system SHALL CONTINUE TO hit exactly the tile under the pointer, and while an altar viewport is set, a pointer outside it SHALL CONTINUE TO hit nothing

3.6 WHEN an altar viewport rect is set, changed or cleared THEN the system SHALL CONTINUE TO frame the camera for the rect's shape (the whole canvas once it is cleared) and to ignore an invalid rect as it does today

3.7 WHEN the user enters Freecam THEN the system SHALL CONTINUE TO start Freecam from the current built-in camera without a jump, with the camera inside the Freecam bounds and painting turned off

3.8 WHEN the user leaves Freecam THEN the system SHALL CONTINUE TO return the camera to the built-in framing for the current grid size, view and frame shape

3.9 WHEN a camera pose is held from outside (as Freecam does) THEN the system SHALL CONTINUE TO leave the camera where that pose puts it, also when the frame changes shape or the grid is resized, with only the field of view and aspect following the frame

3.10 WHEN the drawing size, frame shape, grid size or view changes THEN the system SHALL CONTINUE TO report a viewport world height that matches the built-in camera's current framing, so critter particles keep their on-screen size relative to the tiles

3.11 WHEN any grid size is shown THEN the system SHALL CONTINUE TO show the altar with no more fog haze than at 16x16 and with nothing on the stage cut off by the camera's draw distance

3.12 WHEN the user switches between 3D Tilt and 2D Top or resizes the grid THEN the system SHALL CONTINUE TO apply the built-in framing for the new view or size straight away (unless a camera pose is held), and the 2D Top view SHALL CONTINUE TO work at every size

3.13 WHEN a share link (`#v1`) is created or opened THEN the system SHALL CONTINUE TO restore the same grid size, runes, critters, scale and tempo, accept sizes from 8 to 32 per side and reject other sizes as it does today, and the camera framing SHALL NOT be stored in the link
