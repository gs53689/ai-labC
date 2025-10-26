let map, tilesLayer, rasterImage;
const startZoom = 13;

function initMap() {
  map = L.map("map").setView([54.428, 18.598], startZoom);
  tilesLayer = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    }
  ).addTo(map);
}

// Geolocation
async function requestLocation() {
  if (!navigator.geolocation) {
    alert("Geolocation API niedostępne w tej przeglądarce");
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      document.getElementById(
        "coords"
      ).textContent = `Współrzędne: ${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      L.marker([lat, lon])
        .addTo(map)
        .bindPopup("Twoja lokalizacja")
        .openPopup();
      map.setView([lat, lon], 14);
    },
    (err) => {
      alert("Błąd pobierania lokalizacji: " + err.message);
    }
  );
}

// Powiadomienia
async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    alert("Powiadomienia nieobsługiwane");
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm === "granted") {
    new Notification("Powiadomienia włączone", {
      body: "Powodzenia w układaniu!",
    });
  } else {
    alert("Brak zgody na powiadomienia");
  }
}

// Eksport mapy do canvas i raster
async function exportMapRaster() {
  // Wykorzystujemy bibliotekę leaflet-image? Nie korzystamy z zewn. bibliotek => renderujemy warstwę tiles do canvas ręcznie.
  // Pobieramy zawartość okna mapy -> tworzymy canvas, rysujemy kafelki z tile URL (przybliżenie wideł)
  const size = 480; // docelowy rozmiar obrazu do podziału
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const bounds = map.getBounds();
  const zoom = map.getZoom();
  const nw = bounds.getNorthWest();
  const se = bounds.getSouthEast();

  // obliczamy tile range
  const tileSize = 256;
  function long2tile(lon, zoom) {
    return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
  }
  function lat2tile(lat, zoom) {
    return Math.floor(
      ((1 -
        Math.log(
          Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)
        ) /
          Math.PI) /
        2) *
        Math.pow(2, zoom)
    );
  }

  const x1 = long2tile(nw.lng, zoom);
  const x2 = long2tile(se.lng, zoom);
  const y1 = lat2tile(nw.lat, zoom);
  const y2 = lat2tile(se.lat, zoom);

  const promises = [];
  // Rysujemy kafelki w przybliżeniu, skalując obraz do canvas
  for (let x = x1; x <= x2; x++) {
    for (let y = y1; y <= y2; y++) {
      const url = `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
      promises.push(
        loadImage(url)
          .then((img) => ({ img, x, y }))
          .catch(() => null)
      );
    }
  }
  const imgs = await Promise.all(promises);
  // Na prostotę — obliczamy bounding box pixelowy z tile indexów
  const minX = x1,
    minY = y1;
  const totalWidth = (x2 - x1 + 1) * tileSize;
  const totalHeight = (y2 - y1 + 1) * tileSize;
  // Tworzymy tymczasowy canvas z całym obszarem kafelków
  const tmp = document.createElement("canvas");
  tmp.width = totalWidth;
  tmp.height = totalHeight;
  const tctx = tmp.getContext("2d");
  imgs.forEach((obj) => {
    if (!obj) return;
    const px = (obj.x - minX) * tileSize;
    const py = (obj.y - minY) * tileSize;
    tctx.drawImage(obj.img, px, py, tileSize, tileSize);
  });
  // Skalujemy do docelowego rozmiaru
  ctx.drawImage(
    tmp,
    0,
    0,
    totalWidth,
    totalHeight,
    0,
    0,
    canvas.width,
    canvas.height
  );

  rasterImage = canvas; // zachowujemy
  // dla testu otwieramy w nowej karcie
  const dataUrl = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = "map_raster.png";
  a.click();

  // Po eksporcie dzielimy obraz i przygotowujemy elementy
  sliceIntoPieces(canvas);
}

function loadImage(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = url;
  });
}

function sliceIntoPieces(canvas) {
  const cols = 4,
    rows = 4;
  const pw = canvas.width / cols,
    ph = canvas.height / rows;
  const piecesContainer = document.getElementById("pieces");
  piecesContainer.innerHTML = "";
  const board = document.getElementById("board");
  board.innerHTML = "";

  const pieces = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tileCanvas = document.createElement("canvas");
      tileCanvas.width = pw;
      tileCanvas.height = ph;
      const tctx = tileCanvas.getContext("2d");
      tctx.drawImage(canvas, c * pw, r * ph, pw, ph, 0, 0, pw, ph);
      const dataUrl = tileCanvas.toDataURL("image/png");
      pieces.push({ r, c, src: dataUrl, index: r * cols + c });
    }
  }
  // tworzymy pola na planszy
  for (let i = 0; i < 16; i++) {
    const slot = document.createElement("div");
    slot.classList.add("tile");
    slot.dataset.slot = i;
    slot.dataset.correct = i;
    slot.addEventListener("dragover", (ev) => ev.preventDefault());
    slot.addEventListener("drop", handleDrop);
    board.appendChild(slot);
  }

  // mieszamy i dodajemy na stół
  shuffleArray(pieces);
  pieces.forEach((p) => {
    const div = document.createElement("div");
    div.classList.add("piece");
    div.draggable = true;
    div.style.backgroundImage = `url(${p.src})`;
    div.dataset.index = p.index; // poprawna pozycja
    div.addEventListener("dragstart", handleDragStart);
    document.getElementById("pieces").appendChild(div);
  });
  updateStatus();
}

function handleDragStart(e) {
  e.dataTransfer.setData("text/plain", e.target.dataset.index);
}

function handleDrop(e) {
  e.preventDefault();
  const index = e.dataTransfer.getData("text/plain");
  const pieceEl = [...document.querySelectorAll(".piece")].find(
    (el) => el.dataset.index === index
  );
  if (!pieceEl) return;
  // jeśli w slocie już jest element — przenieś go z powrotem na stół
  if (e.target.querySelector(".piece")) {
    document
      .getElementById("pieces")
      .appendChild(e.target.querySelector(".piece"));
  }
  e.target.appendChild(pieceEl);
  updateStatus();
}

function updateStatus() {
  const board = document.getElementById("board");
  let correct = 0;
  for (const slot of board.children) {
    const correctIndex = slot.dataset.correct;
    const piece = slot.querySelector(".piece");
    if (piece && piece.dataset.index === correctIndex) correct++;
  }
  document.getElementById(
    "status"
  ).textContent = `Poprawnie ustawionych: ${correct}/16`;
  if (correct === 16) {
    // powiadomienie systemowe
    if (Notification.permission === "granted") {
      new Notification("Gratulacje!", { body: "Ułożyłeś mapę!" });
    } else {
      alert("Ułożyłeś mapę! (Brak zgody na powiadomienia)");
    }
  }
}

function shuffleArray(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

// podpinamy przyciski
window.addEventListener("DOMContentLoaded", () => {
  initMap();
  document.getElementById("locBtn").addEventListener("click", requestLocation);
  document
    .getElementById("notifyBtn")
    .addEventListener("click", requestNotificationPermission);
  document
    .getElementById("exportBtn")
    .addEventListener("click", exportMapRaster);
});
