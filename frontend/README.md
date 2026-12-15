# Intera — Frontend (Vite + React)

Intera lets businesses show their products as interactive 3D models. Customers unlock a shop's catalog with a time-limited code and place furniture in a virtual room in the browser.

Web Technologies (CSC336) · COMSATS University Islamabad, Abbottabad Campus · Teacher: Bushra Mushtaq

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in /dist
```

Requires Node.js 18 or newer.

## Pages

| Route        | Page                                                    |
|--------------|---------------------------------------------------------|
| `/`          | Landing page (hero, features, how it works, pricing…)   |
| `/explore`   | Product catalog with search, filters and 3D preview      |
| `/studio`    | Room Studio — place and arrange furniture in a 3D room   |
| `/access`    | Enter a shop's live code to unlock its catalog           |
| `/dashboard` | Business dashboard with stats, products and live code    |
| `/login`     | Sign in / create account                                 |

## Who built what

| Member | Reg. No. | Components |
|---|---|---|
| Muhammad Hashir Javed | FA24-BSE-034 | `App` (routing), `Navbar`, `Footer`, `Hero`, `FurnitureModel`, `RoomScene`, `Studio` page |
| Muhammad Shayan Hassan | FA24-BSE-024 | `Catalog`, `ProductCard`, `ProductModal`, `CodeEntry`, `AccessCode`, `AuthForm`, `utils/accessCode.js`, `data/catalog.js`, `Explore` / `Access` / `Login` pages |
| Tayab | FA24-BSE-007 | `Pricing`, `StatCard`, `ProductTable`, `Dashboard` page, `NotFound` page |
| Wasif Ali Khan | FA24-BSE-019 | `Features`, `HowItWorks`, `Industries`, `ContactForm`, Intera logo (`public/intera.svg`) |

Each file also names its author in the comment at the top.

## Tech

React 19, Vite, React Router, Three.js with React Three Fiber and Drei. Fonts are bundled with Fontsource, so the app works offline.

The backend (next phase) is Node.js + Express with MongoDB, a REST API that the web app and the mobile app will both use. Until it is connected, the frontend uses the sample data in `src/data/catalog.js`.
