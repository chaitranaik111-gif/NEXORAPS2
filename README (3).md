# Container Terminal & Crane Scheduler

Bid2Build Round 3 · Problem 1: High-Throughput Maritime Port Container Terminal & Crane Scheduler

A browser-based scheduler that jointly handles berth allocation, quay-crane work and yard stacking for a container terminal. It runs a naive baseline and an optimized scheduler on the same random scenario so you can see the difference.

## Problem

Vessels arrive with containers to load and unload, within tight tidal and berthing windows. Export containers buried under import containers force reshuffles, which delay vessel departures and cascade into port-wide bottlenecks.

## What the app does

1. **Generates a scenario** from a seed: vessels with arrival times, move counts and planned departures; export containers with receive and load times; import containers already stacked in the yard.
2. **Simulates the yard** as an event timeline. Each time a container is retrieved, every container above it is reshuffled and re-placed. Reshuffles on export containers are charged to the vessel that loads them.
3. **Schedules berths and quay cranes** for two berths with two cranes each. A reshuffle adds time to the vessel it delays.
4. **Compares two strategies** side by side:

| Area | Naive baseline | Optimized |
|---|---|---|
| Yard stacking | First free stack | Place each container where it blocks the fewest containers that leave sooner |
| Berth allocation | First come, first served | Earliest deadline first |

5. **Reports** total and export reshuffles, average turnaround, makespan, late vessels, a berth timeline (Gantt) and a per-vessel table.

## Run it locally

No build step and no dependencies. Open `index.html` in any modern browser.

## Deploy on Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project**, import the repository, and leave the framework preset as **Other**.
3. Deploy. The root `index.html` is served automatically.

## Model assumptions (simplified on purpose)

- Times are in minutes. A crane move takes 2 minutes. Each berth has 2 cranes.
- A reshuffle adds 3 minutes to the vessel it delays.
- Export containers are due at the vessel's planned loading time. Import containers are picked up at random times.
- Crane sequencing is simplified to fixed crane pools per berth. Finer-grained crane-by-crane sequencing is a possible extension.

## Results to expect

Across 200 random seeds with the default settings:

- Optimized stacking cut yard reshuffles from about 74 to about 22 on average, and it never increased them in any seed.
- Average vessel turnaround fell from about 62 to about 38 minutes.
- Vessels finishing after their deadline fell from about 2.4 to about 0.16 per scenario.

The deadline window is set by `DEADLINE_SLACK` in `index.html`. Looser windows (for example 300 to 420 minutes) make late vessels disappear for both strategies, so the tight default is what shows the berth-side benefit.

## Files

- `index.html`: the page and its styles
- `app.js`: the scheduling logic and UI code (loaded by `index.html`)
- `README.md`: this file

## Team

Add your Team ID and member names here.

## Attribution

Built with AI assistance. Team members should read and be able to explain every part of the code before submission.
