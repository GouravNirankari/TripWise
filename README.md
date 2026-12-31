# TripWise — Smart Travel Planner

A responsive, interactive travel planning web application built with HTML, CSS, and Vanilla JavaScript. TripWise helps users explore destinations, check weather conditions, convert currencies, organize itineraries, and manage travel budgets in one place.

## Problem Statement
Planning a trip often involves using multiple platforms to research destinations, check weather conditions, convert currencies, organize activities, and track expenses. Managing all this information separately can make travel planning time-consuming and difficult.

TripWise aims to simplify this process by bringing these essential tools together in a single web application, helping users explore destinations, organize itineraries, monitor budgets, and make informed travel decisions.

## Live Demo

[Open TripWise](https://gouravnirankari.github.io/TripWise/)

## Features

### Destination Discovery
- Search destinations using the Open-Meteo Geocoding API.
- View destination details, including country and location information.
- Compare two destinations.
- Save favourite destinations.
- Debounced search for a smoother experience.

### Weather Dashboard
- View current weather conditions.
- Check temperature, humidity, wind speed, and other weather information.
- View multi-day weather forecasts.
- Handle API errors and retry failed requests.

### Currency Converter
- Convert between supported currencies.
- Retrieve exchange rates using the Frankfurter API.
- Validate inputs and display conversion results.

### Itinerary Management
- Create, edit, and delete activities.
- Organize activities by date and category.
- Filter and sort itinerary activities.
- Detect overlapping activities.
- Print the itinerary.

### Budget Management
- Set a trip budget.
- Track total expenses and remaining budget.
- Calculate daily average spending.
- View category-wise expenses and budget utilization.

### Additional Features
- Dark mode with saved preference.
- Favourite destinations.
- Destination comparison.
- Duplicate trips.
- Export trip data as JSON.
- LocalStorage persistence.
- Responsive mobile layout.
- Loading, empty, validation, and error states.

## Screenshots

### Main Dashboard
![TripWise Dashboard](screenshots/dashboard.png)

### Weather Forecast
![Weather Forecast](screenshots/weather.png)

### Itinerary Management
![Itinerary Management](screenshots/itinerary.png)

### Budget Analytics
![Budget Analytics](screenshots/budget.png)

### Destination Comparison
![Destination Comparison](screenshots/comparison.png)

## Responsive Design
TripWise is designed to work across desktop, tablet, and mobile devices.

The application uses CSS media queries and flexible layouts to adapt its interface to different screen sizes, ensuring that users can access its travel planning features comfortably on smaller screens as well as larger displays.

## Technologies Used

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | Styling and responsive layout |
| Vanilla JavaScript | Application logic and DOM manipulation |
| LocalStorage | Persistent browser-side data |
| Open-Meteo Geocoding API | Destination search |
| Open-Meteo Weather API | Weather information and forecasts |
| Frankfurter API | Currency exchange rates |

## APIs Used

**1. Open-Meteo Geocoding API**

Used to search for destinations and retrieve geographical information.

Documentation: https://open-meteo.com/en/docs/geocoding-api

**2. Open-Meteo Weather API**

Used to retrieve current weather conditions and weather forecasts.

Documentation: https://open-meteo.com/en/docs

**3. Frankfurter API**

Used to retrieve exchange rates and perform currency conversions.

Documentation: https://frankfurter.dev/

No API keys are required for the APIs used in this project.

## Getting Started

### Prerequisites
- A modern web browser.
- Visual Studio Code (recommended).
- Live Server extension (recommended).

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/GouravNirankari/TripWise
   ```

2. Navigate to the project directory:

   ```bash
   cd tripwise
   ```

3. Open the project in Visual Studio Code.

4. Run `index.html` using Live Server.

Alternatively, open `index.html` directly in a browser.

## Data Storage

TripWise uses browser LocalStorage to save trip information and user preferences.

Saved information may include:
- Trips and activities.
- Budget information.
- Favourite destinations.
- Theme preference.
- Last selected trip.

Data is stored locally in the browser and is not synchronized between different devices or browsers.

## Project Structure

```text
tripwise/
│
├── index.html
├── style.css
├── script.js
└── README.md
```

## Known Limitations

- No user authentication or cloud synchronization.
- Trip data is stored locally in the browser.
- No hotel or flight booking functionality.
- No real-time collaboration.
- Multiple destinations within a single trip are not currently supported.
- Weather-based activity recommendations and drag-and-drop itinerary reordering are not currently supported.

## Future Improvements

- Weather-aware activity recommendations.
- Multiple destinations within a single trip.
- Drag-and-drop itinerary organization.
- Cloud-based trip synchronization.
- Collaborative trip planning.

## Project Information

**Project:** TripWise — Smart Travel Planner  
**Type:** Frontend Web Development Project  
**Technologies:** HTML, CSS, Vanilla JavaScript  
**Deployment:** GitHub Pages

---

Built as a learning project to explore DOM manipulation, asynchronous JavaScript, API integration, event handling, data persistence, and responsive web development.