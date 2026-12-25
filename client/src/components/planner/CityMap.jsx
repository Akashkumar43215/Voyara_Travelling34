import L from "leaflet";
import "leaflet/dist/leaflet.css";
import React, { useEffect, useRef } from "react";

import { useLanguage } from "../../context/LanguageContext";

/** The state's cities on a map; tapping a dot picks it. The chips below do the same from the keyboard. */
const CityMap = ({ cities, picked, onPick }) => {
  const { t: tx } = useLanguage();
  const box = useRef(null);
  const map = useRef(null);
  const dots = useRef(null);
  const pick = useRef(onPick);
  pick.current = onPick; // the markers must always call the latest handler

  const located = cities.filter((c) => c.latitude != null && c.longitude != null);

  useEffect(() => {
    map.current = L.map(box.current, { scrollWheelZoom: false });
    // OpenStreetMap refuses tiles without a referrer, and the site sends none by default
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "&copy; OpenStreetMap", referrerPolicy: "strict-origin-when-cross-origin" }).addTo(map.current);
    dots.current = L.layerGroup().addTo(map.current);

    return () => map.current.remove();
  }, []);

  useEffect(() => {
    if (located.length) map.current.fitBounds(located.map((c) => [c.latitude, c.longitude]), { padding: [30, 30], maxZoom: 9 });
  }, [cities]);

  useEffect(() => {
    dots.current.clearLayers();
    located.forEach((c) => {
      const on = picked.includes(c.name);

      L.circleMarker([c.latitude, c.longitude], { radius: on ? 10 : 7, weight: 2, color: "#14324a", fillColor: on ? "#14324a" : "#fff", fillOpacity: 1 })
        .bindTooltip(tx(c.name), { permanent: true, direction: "top" })
        .on("click", () => pick.current(c.name))
        .addTo(dots.current);
    });
  }, [cities, picked, tx]);

  return <div ref={box} className="tp-map" role="region" aria-label={tx("Map of cities")} />;
};

export default CityMap;
