<h1 align="center">🏎️ APEX GP — Racing Evolution</h1>

<h3 align="center"><i>Every Millisecond. Every Corner. Every Victory.</i></h3>

<p align="center">
  <img src="https://img.shields.io/badge/STATUS-IN%20DEVELOPMENT-orange?style=for-the-badge" alt="Project Status">
  <img src="https://img.shields.io/badge/GENRE-3D%20RACING-red?style=for-the-badge" alt="Genre">
  <img src="https://img.shields.io/badge/PLATFORM-WEB-blue?style=for-the-badge" alt="Platform">
  <img src="https://img.shields.io/badge/POWERED%20BY-THREE.JS-black?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vite-build-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/Assets-100%25%20procedural-00E5FF?style=flat-square" alt="Procedural assets">
</p>

**APEX GP** is an AI-assisted, browser-based 3D racing game inspired by open-wheel motorsport. It combines a procedurally generated circuit, a detailed open-wheel car, responsive arcade-sim driving, AI opponents and a motorsport-style HUD, all running in the browser with no external assets or paid APIs.

---

## 📑 Table of Contents

- [Project Overview](#-project-overview)
- [Key Features](#-key-features)
- [Technology Stack](#-technology-stack)
- [Controls](#-controls)
- [Screenshots](#-screenshots)
- [Getting Started](#-getting-started)
- [Project Structure](#-project-structure)
- [Configuration](#-configuration)
- [Development Roadmap](#-development-roadmap)
- [Future Enhancements](#-future-enhancements)
- [Contributing](#-contributing)
- [License](#-license)
- [Disclaimer](#-disclaimer)
- [Developer](#-developer)

---

## 🎮 Project Overview

Start the race, wait for the five lights to go out, and drive three laps around a closed circuit against three AI-controlled rivals. Brake late, control the slides, use your boost on the straights and fight for position.

The goal is a visually immersive and genuinely playable racing experience built with modern web technologies. The project is developed in clear stages, with each stage tested and stable before the next begins.

## ✨ Key Features

Status legend: ✅ implemented · 🚧 in progress · 🗓️ planned

| Status | Feature | Description |
| :----: | ------- | ----------- |
| ✅ | 🏎️ 3D Racing | Real-time Three.js rendering of a closed-loop circuit |
| ✅ | 🎥 Chase Camera | Smooth third-person camera with speed-based FOV |
| ✅ | ⚡ Driving Mechanics | Acceleration, braking, speed-sensitive steering, grip, drifting, handbrake and boost |
| ✅ | 🤖 AI Opponents | Three rivals following a racing line derived from the track |
| ✅ | 🏁 Race System | Countdown lights, three laps, checkpoints, race positions and finish screen |
| ✅ | 📊 Racing HUD | Speed (km/h), RPM, gear, lap, position, lap timer and best lap |
| 🚧 | 🌦️ Visual Effects | Lighting, shadows, reflections, atmosphere and time-of-day presets |
| 🚧 | 🏟️ Environment | Grandstands, pit lane, barriers, scenery and detailed car models |
| 🗓️ | 🔧 Race Strategy | Tyre wear, fuel, pit stops and dynamic weather |
| 🗓️ | 🏆 Race Results | Leaderboard and best-lap records |

> Statuses reflect the current development stage and are updated as the project progresses.

## 🛠️ Technology Stack

| Technology | Purpose |
| ---------- | ------- |
| Google AI Studio | AI-assisted application development |
| React 18 | Menus, HUD and screen flow |
| TypeScript (strict) | Application logic and type safety |
| Three.js | 3D graphics and rendering |
| WebGL | Hardware-accelerated browser graphics |
| Vite | Development server and production build |
| Web Audio API | Procedural engine and effect sounds |
| Custom arcade-sim physics | Vehicle dynamics and collision handling |

All geometry, textures, sky and audio are generated in code. No downloaded models, no API keys.

## 🎮 Controls

| Action | Keyboard |
| ------ | -------- |
| Accelerate | `W` / `↑` |
| Brake / Reverse | `S` / `↓` |
| Steer Left | `A` / `←` |
| Steer Right | `D` / `→` |
| Handbrake (drift) | `SPACE` |
| Speed Boost | `SHIFT` |
| Reset to track | `R` |
| Toggle camera | `C` |
| Pause | `P` / `ESC` |
| Mute audio | `M` |
| Performance overlay | `F3` *(planned, Stage 2)* |

> Controls may be refined during development.

## 📸 Screenshots

Gameplay screenshots will appear here once they are added to the repository.

<!--
HOW TO ADD SCREENSHOTS
1. Create the folder docs/screenshots/ in the repository.
2. Save your images there (main-menu.png, gameplay.png, racing-hud.png).
3. Delete this comment block and uncomment the lines below.

![APEX GP Main Menu](docs/screenshots/main-menu.png)
![APEX GP Gameplay](docs/screenshots/gameplay.png)
![APEX GP Racing HUD](docs/screenshots/racing-hud.png)
-->

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS version recommended)
- npm (included with Node.js)
- A modern browser with WebGL support (Chrome, Edge, Firefox or Safari)

### Installation

**1. Clone the repository** (replace `YOUR_USERNAME` with your GitHub username)

```bash
git clone https://github.com/YOUR_USERNAME/apex-gp.git
```

**2. Open the project folder**

```bash
cd apex-gp
```

**3. Install dependencies**

```bash
npm install
```

**4. Start the development server**

```bash
npm run dev
```

**5. Launch the game**

Open the local URL shown in your terminal, typically `http://localhost:5173`.

### Production build

```bash
npm run build     # creates an optimized build in /dist
npm run preview   # serves the production build locally
```

### Troubleshooting

| Problem | Fix |
| ------- | --- |
| Black screen or WebGL error | Enable hardware acceleration in your browser and update your graphics drivers |
| Low frame rate | Lower the graphics quality in the pause menu or close other heavy tabs |
| No sound | Click the page once; browsers only start audio after a user interaction |
| Keys not responding | Click inside the game window to give it keyboard focus |

## 📱 Party mode (local Wi-Fi)

Turn up to 4 phones on the same Wi-Fi network into low-latency tilt/touch controllers with no cloud services, no external relays, and no API keys. Everything runs locally on the host laptop over a single HTTPS server (`express` + `ws` on `/ws`).

### Requirements

- Host laptop and phones connected to the **same local Wi-Fi network** (or a mobile hotspot).
- **Node.js** LTS installed on the host laptop.
- Modern mobile browser (Chrome on Android, Safari on iPhone).

### Commands

```bash
npm run party      # builds /dist and starts the HTTPS + WebSocket relay server on port 3000
npm run party:dev  # restarts the relay server quickly against the existing /dist build
PORT=4000 npm run party  # optional custom port override
```

On startup, the server prints the `localhost` URL, every detected LAN IPv4 URL, and a scannable QR code in the terminal. A self-signed TLS certificate (covering `localhost` and all detected LAN IPs in its Subject Alternative Names) is generated on first run and cached in `/server/.cert`. HTTPS is required so mobile browsers unlock tilt steering (`DeviceOrientation`).

### How to join from phones

1. On the host laptop, open the printed URL and click **Party Mode** on the home screen.
2. A **4-letter room code** and a QR code pointing to `https://<LAN-IP>:<port>/?role=controller&room=<CODE>` appear (never `localhost`).
3. Scan the QR code with each phone's camera (or type the URL and room code manually).
4. Accept the self-signed certificate warning once (steps below).
5. Enter a driver name and tap **Join Lobby**. Up to 4 phones can connect; each shows its live ping (`ms`) and connection state.
6. On the phone, tap **Touch / Tilt** to toggle tilt steering (iPhone prompts for motion sensor access on tap), then use **Gas**, **Brake**, **Drift**, and **ERS**.

### Accepting the self-signed certificate

Because the certificate is generated locally for your laptop's Wi-Fi IP, browsers show a one-time warning:

- **Android (Chrome)**: Tap **Advanced** → **Proceed to `<LAN-IP>` (unsafe)**.
- **iPhone (Safari)**: Tap **Show Details** → **visit this website** → **Visit Website** (confirm with passcode/Face ID if prompted).

Since the web app and WebSocket relay (`/ws`) share the exact same HTTPS origin and port, you only need to accept the certificate **once per phone**.

### Troubleshooting (Party mode)

| Problem | Fix |
| ------- | --- |
| Phone cannot load the page (timeout) | Allow Node.js / port `3000` (or your `PORT`) through the laptop firewall (Windows Defender Firewall, macOS Firewall, or `ufw`). |
| Works on laptop, fails on phone on campus/public Wi-Fi | Many routers enable **AP / Client Isolation**, blocking device-to-device traffic. Switch to a home router or use the **hotspot fallback** below. |
| Hotspot fallback | Turn on your phone's personal hotspot (or the laptop's mobile hotspot), connect all devices to it, restart `npm run party` so the new IP is added to the certificate SANs, and scan the new QR code. |
| Laptop switched Wi-Fi networks | Restart `npm run party`. The server detects the changed LAN IPv4 address and automatically regenerates `/server/.cert` with the new IP. |
| Tilt steering does not respond on iPhone | Verify you loaded the page over `https://`, tapped **Touch** to switch to **Tilt On**, and accepted the motion permission prompt. |
| Disconnected phone or host refresh | Controllers automatically reconnect with exponential backoff (up to 5 s) and rejoin with the same driver ID. If the host disconnects, the room stays alive for 60 seconds so the host can reconnect. |

## 🗂️ Project Structure

```text
apex-gp/
├── docs/
│   └── screenshots/          # README images
├── public/
├── src/
│   ├── game/
│   │   ├── config.ts         # All tuning constants (handling, boost, AI, laps)
│   │   ├── GameEngine.ts     # Renderer, scene and fixed-timestep game loop
│   │   ├── input/            # Keyboard input manager
│   │   ├── vehicle/          # Vehicle physics and procedural car model
│   │   ├── track/            # Track generation, scenery and checkpoints
│   │   ├── ai/               # AI drivers
│   │   ├── race/             # Countdown, laps, positions and timing
│   │   ├── camera/           # Chase camera
│   │   └── effects/          # Particles and procedural audio
│   └── ui/                   # React screens and HUD
├── package.json
└── README.md
```

> The layout may change slightly as the project grows. It reflects the intended architecture.

## ⚙️ Configuration

Handling and race behavior are tuned in one place: `src/game/config.ts`.

| Setting | Effect |
| ------- | ------ |
| Max speed, acceleration, braking | Overall car performance |
| Grip and drift factor | How easily the car slides |
| Steering limits | How sharply the car turns at speed |
| Boost strength, duration, cooldown | Boost behavior |
| Lap count | Race length |
| AI skill levels | Opponent pace and mistakes |

## 🗺️ Development Roadmap

### Stage 1 — Core 3D Racing
- [x] Create the 3D racing environment
- [x] Develop the player's racing car
- [x] Implement vehicle movement and controls
- [x] Build the racing circuit and track boundaries
- [x] Implement the third-person camera system
- [x] Develop lap detection and race progression

### Stage 2 — Realistic Environment
- [ ] Higher-detail car geometry and team liveries
- [ ] Detailed track surfaces, kerbs, barriers and pit lane
- [ ] Grandstands, crowd and trackside scenery
- [ ] Lighting, shadows and time-of-day presets
- [ ] Graphics quality settings and performance tools

### Stage 3 — Racing Intelligence
- [x] Introduce AI-controlled opponents (basic)
- [x] Create the racing dashboard
- [x] Implement collision systems (basic)
- [ ] Smarter overtaking, defending and racing lines
- [ ] Difficulty levels and realistic AI mistakes

### Stage 4 — Advanced Gameplay
- [ ] Tyre compounds, grip differences and wear
- [ ] Fuel load and consumption
- [ ] Pit stops and race strategy
- [ ] Dynamic weather

### Stage 5 — Professional Polish
- [x] Basic engine sound
- [ ] Enhanced audio and environmental sound
- [ ] Cinematic replays
- [ ] Garage and team selection
- [ ] Race results, best-lap records and leaderboard
- [ ] Additional circuits and racing modes

## 🔮 Future Enhancements

- Multiple international-style circuits
- Customizable cars and liveries
- Advanced AI racing strategies
- Quick Race and Time Trial modes
- Competitive leaderboards
- Gamepad and mobile touch support
- Enhanced vehicle physics, potentially with a dedicated physics engine such as Rapier

## 🤝 Contributing

Ideas, suggestions and contributions are welcome.

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m "Add your feature"`
4. Push the branch: `git push origin feature/your-feature`
5. Open a pull request.

## 📄 License

This project is released under the MIT License. Add a `LICENSE` file to the repository root to make it official, or replace this section with the license you prefer.

## ⚠️ Disclaimer

APEX GP is an independent motorsport-inspired game created for educational and experimental purposes. It is not affiliated with or endorsed by Formula One, the FIA or any official racing team. All team names, liveries and sponsors in the game are fictional. Any third-party trademarks remain the property of their respective owners.

## 👨‍💻 Developer

**Subash S**

Exploring AI-assisted development, 3D graphics, interactive applications and modern web technologies.

---

<p align="center">
  <strong>🏁 APEX GP — PUSH BEYOND THE LIMITS.</strong>
  <br>
  Every lap tells a story. Every corner creates an opportunity.
  <br><br>
  <i>Built with passion for speed, technology and racing.</i>
</p>
