"""Xiaohe Device Skill: Open-Meteo Weather API -> typed sensor entities."""

from __future__ import annotations

import asyncio
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

for _parent in Path(__file__).resolve().parents:
    _candidate = _parent / "sdk" / "python" / "src"
    if _candidate.is_dir():
        if str(_candidate) not in sys.path:
            sys.path.insert(0, str(_candidate))
        break

from xiaohe_sdk import SkillApp  # noqa: E402

DEFAULT_API_URL = "https://api.open-meteo.com/v1/forecast"

# WMO Weather interpretation codes (Open-Meteo standard) -> (label, icon)
WMO_CODES: dict[int, tuple[str, str]] = {
    0: ("Clear sky", "sun"),
    1: ("Mainly clear", "sun"),
    2: ("Partly cloudy", "cloud-sun"),
    3: ("Overcast", "cloud"),
    45: ("Fog", "fog"),
    48: ("Depositing rime fog", "fog"),
    51: ("Light drizzle", "rain"),
    53: ("Moderate drizzle", "rain"),
    55: ("Dense drizzle", "rain"),
    56: ("Light freezing drizzle", "rain"),
    57: ("Dense freezing drizzle", "rain"),
    61: ("Slight rain", "rain"),
    63: ("Moderate rain", "rain"),
    65: ("Heavy rain", "rain"),
    66: ("Light freezing rain", "rain"),
    67: ("Heavy freezing rain", "rain"),
    71: ("Slight snow", "snow"),
    73: ("Moderate snow", "snow"),
    75: ("Heavy snow", "snow"),
    77: ("Snow grains", "snow"),
    80: ("Slight rain showers", "rain"),
    81: ("Moderate rain showers", "rain"),
    82: ("Violent rain showers", "rain"),
    85: ("Slight snow showers", "snow"),
    86: ("Heavy snow showers", "snow"),
    95: ("Thunderstorm", "storm"),
    96: ("Thunderstorm with hail", "storm"),
    99: ("Severe thunderstorm", "storm"),
}


def describe_wmo_code(code: int) -> tuple[str, str]:
    return WMO_CODES.get(int(code), (f"Weather code {code}", "cloud"))


_CARDINALS = [
    "N", "N-NE", "NE", "E-NE", "E", "E-SE", "SE", "S-SE",
    "S", "S-SW", "SW", "W-SW", "W", "W-NW", "NW", "N-NW",
]


def degrees_to_cardinal(deg: float) -> str:
    idx = int((deg % 360.0) / 22.5 + 0.5) % 16
    return _CARDINALS[idx]


def _iso_time_hhmm(raw: str | None) -> str | None:
    if not raw or "T" not in raw:
        return None
    return raw.split("T", 1)[1][:5]


def _weekday_short(iso_date: str) -> str:
    from datetime import date

    try:
        d = date.fromisoformat(iso_date[:10])
        return d.strftime("%a").upper()
    except ValueError:
        return iso_date[:3].upper()


@dataclass
class WeatherSnapshot:
    temperature_c: float
    apparent_temp_c: float
    humidity_pct: float
    wind_speed_kmh: float
    wmo_code: int
    condition: str
    icon: str
    is_day: bool
    location_name: str
    source: str
    pressure_hpa: float | None = None
    wind_direction_deg: float | None = None
    wind_direction: str | None = None
    uv_index: float | None = None
    sunrise: str | None = None
    sunset: str | None = None
    forecast: list[dict[str, Any]] | None = None


def _build_meta(snap: WeatherSnapshot) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "location": snap.location_name,
        "wmo_code": snap.wmo_code,
        "condition": snap.condition,
        "icon": snap.icon,
        "is_day": snap.is_day,
        "provider": snap.source,
    }
    if snap.pressure_hpa is not None:
        meta["pressure_hpa"] = snap.pressure_hpa
    if snap.wind_direction_deg is not None:
        meta["wind_direction_deg"] = snap.wind_direction_deg
    if snap.wind_direction is not None:
        meta["wind_direction"] = snap.wind_direction
    if snap.uv_index is not None:
        meta["uv_index"] = snap.uv_index
    if snap.sunrise is not None:
        meta["sunrise"] = snap.sunrise
    if snap.sunset is not None:
        meta["sunset"] = snap.sunset
    if snap.forecast:
        meta["forecast"] = snap.forecast
    return meta


def fetch_open_meteo(
    latitude: float,
    longitude: float,
    location_name: str,
    api_base_url: str = DEFAULT_API_URL,
    timeout_secs: float = 10.0,
) -> WeatherSnapshot:
    params = urllib.parse.urlencode(
        {
            "latitude": f"{latitude:.4f}",
            "longitude": f"{longitude:.4f}",
            "current": (
                "temperature_2m,relative_humidity_2m,apparent_temperature,"
                "is_day,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure"
            ),
            "daily": (
                "weather_code,temperature_2m_max,temperature_2m_min,"
                "precipitation_sum,uv_index_max,sunrise,sunset,"
                "wind_speed_10m_max,wind_direction_10m_dominant"
            ),
            "forecast_days": "6",
            "timezone": "auto",
        }
    )
    sep = "&" if "?" in api_base_url else "?"
    url = f"{api_base_url}{sep}{params}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "xiaohe-open-meteo-weather/0.1.0"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout_secs) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    current = payload.get("current") or {}
    daily = payload.get("daily") or {}
    wmo_code = int(current.get("weather_code", 0))
    condition, icon = describe_wmo_code(wmo_code)

    pressure_raw = current.get("surface_pressure")
    pressure_hpa = round(float(pressure_raw), 0) if pressure_raw is not None else None

    wind_dir_raw = current.get("wind_direction_10m")
    wind_dir_deg = round(float(wind_dir_raw), 0) if wind_dir_raw is not None else None
    wind_dir = degrees_to_cardinal(wind_dir_deg) if wind_dir_deg is not None else None

    times = daily.get("time") or []
    uv_list = daily.get("uv_index_max") or []
    sunrises = daily.get("sunrise") or []
    sunsets = daily.get("sunset") or []
    d_codes = daily.get("weather_code") or []
    d_max = daily.get("temperature_2m_max") or []
    d_min = daily.get("temperature_2m_min") or []
    d_precip = daily.get("precipitation_sum") or []
    d_wind = daily.get("wind_speed_10m_max") or []
    d_wdir = daily.get("wind_direction_10m_dominant") or []

    uv_index = (
        round(float(uv_list[0]), 1)
        if uv_list and uv_list[0] is not None
        else None
    )
    sunrise = _iso_time_hhmm(sunrises[0]) if sunrises else None
    sunset = _iso_time_hhmm(sunsets[0]) if sunsets else None

    forecast: list[dict[str, Any]] = []
    for i, iso_date in enumerate(times[:6]):
        if i >= len(d_max) or i >= len(d_min):
            break
        f_code = int(d_codes[i]) if i < len(d_codes) and d_codes[i] is not None else 0
        _, f_icon = describe_wmo_code(f_code)
        entry: dict[str, Any] = {
            "day": _weekday_short(str(iso_date)),
            "date": str(iso_date),
            "temp_max": round(float(d_max[i]), 1),
            "temp_min": round(float(d_min[i]), 1),
            "precipitation_mm": round(
                float(d_precip[i]) if i < len(d_precip) and d_precip[i] is not None else 0.0,
                1,
            ),
            "icon": f_icon,
            "wind_speed_kmh": round(
                float(d_wind[i]) if i < len(d_wind) and d_wind[i] is not None else 0.0,
                0,
            ),
            "wind_direction_deg": round(
                float(d_wdir[i]) if i < len(d_wdir) and d_wdir[i] is not None else 0.0,
                0,
            ),
        }
        forecast.append(entry)

    return WeatherSnapshot(
        temperature_c=round(float(current["temperature_2m"]), 1),
        apparent_temp_c=round(
            float(current.get("apparent_temperature", current["temperature_2m"])), 1
        ),
        humidity_pct=round(float(current.get("relative_humidity_2m", 0.0)), 1),
        wind_speed_kmh=round(float(current.get("wind_speed_10m", 0.0)), 1),
        wmo_code=wmo_code,
        condition=condition,
        icon=icon,
        is_day=bool(current.get("is_day", 1)),
        location_name=location_name,
        source="open-meteo",
        pressure_hpa=pressure_hpa,
        wind_direction_deg=wind_dir_deg,
        wind_direction=wind_dir,
        uv_index=uv_index,
        sunrise=sunrise,
        sunset=sunset,
        forecast=forecast or None,
    )


class DemoWeatherBackend:
    """Deterministic local weather generator for offline testing and demos."""

    def __init__(self, location_name: str) -> None:
        self._location_name = location_name
        self._tick = 0

    def fetch(self) -> WeatherSnapshot:
        samples = [
            (22.4, 21.8, 48.0, 9.5, 2, True),
            (22.7, 22.1, 46.5, 10.2, 1, True),
            (22.1, 21.5, 50.0, 8.8, 2, True),
        ]
        temp, apparent, hum, wind, code, is_day = samples[self._tick % len(samples)]
        self._tick += 1
        condition, icon = describe_wmo_code(code)
        demo_forecast = [
            {"day": "WED", "date": "2026-12-03", "temp_max": 23.2, "temp_min": 14.1, "precipitation_mm": 0.0, "icon": "cloud-sun", "wind_speed_kmh": 7, "wind_direction_deg": 45},
            {"day": "THU", "date": "2026-12-04", "temp_max": 21.8, "temp_min": 13.5, "precipitation_mm": 6.4, "icon": "rain", "wind_speed_kmh": 18, "wind_direction_deg": 135},
            {"day": "FRI", "date": "2026-12-05", "temp_max": 19.6, "temp_min": 11.2, "precipitation_mm": 0.8, "icon": "rain", "wind_speed_kmh": 15, "wind_direction_deg": 180},
            {"day": "SAT", "date": "2026-12-06", "temp_max": 22.9, "temp_min": 12.0, "precipitation_mm": 0.0, "icon": "sun", "wind_speed_kmh": 10, "wind_direction_deg": 135},
            {"day": "SUN", "date": "2026-12-07", "temp_max": 21.3, "temp_min": 11.8, "precipitation_mm": 0.0, "icon": "sun", "wind_speed_kmh": 9, "wind_direction_deg": 150},
            {"day": "MON", "date": "2026-12-08", "temp_max": 20.5, "temp_min": 10.4, "precipitation_mm": 0.0, "icon": "cloud-sun", "wind_speed_kmh": 14, "wind_direction_deg": 135},
        ]
        return WeatherSnapshot(
            temperature_c=temp,
            apparent_temp_c=apparent,
            humidity_pct=hum,
            wind_speed_kmh=wind,
            wmo_code=code,
            condition=condition,
            icon=icon,
            is_day=is_day,
            location_name=self._location_name,
            source="demo",
            pressure_hpa=1016.0,
            wind_direction_deg=205.0,
            wind_direction="S-SW",
            uv_index=2.0,
            sunrise="07:06",
            sunset="16:49",
            forecast=demo_forecast,
        )


app = SkillApp()
_config: dict[str, Any] = {}
_demo_backend: DemoWeatherBackend | None = None
_poll_task: asyncio.Task[None] | None = None


async def _fetch_snapshot() -> WeatherSnapshot:
    if _demo_backend is not None:
        return _demo_backend.fetch()
    lat = float(_config.get("latitude", 39.9042))
    lon = float(_config.get("longitude", 116.4074))
    loc = str(_config.get("location_name") or "Local")
    api_url = str(_config.get("api_base_url") or DEFAULT_API_URL)
    return await asyncio.to_thread(fetch_open_meteo, lat, lon, loc, api_url)


async def _emit_snapshot(snap: WeatherSnapshot) -> None:
    meta = _build_meta(snap)
    await app.emit_state(
        "sensor.weather_temperature",
        {
            "domain": "sensor",
            "value": snap.temperature_c,
            "unit": "°C",
            "device_class": "temperature",
        },
        extra=meta,
    )
    await app.emit_state(
        "sensor.weather_apparent_temp",
        {
            "domain": "sensor",
            "value": snap.apparent_temp_c,
            "unit": "°C",
            "device_class": "apparent_temperature",
        },
    )
    await app.emit_state(
        "sensor.weather_humidity",
        {
            "domain": "sensor",
            "value": snap.humidity_pct,
            "unit": "%",
            "device_class": "humidity",
        },
    )
    await app.emit_state(
        "sensor.weather_wind_speed",
        {
            "domain": "sensor",
            "value": snap.wind_speed_kmh,
            "unit": "km/h",
            "device_class": "wind_speed",
        },
    )
    await app.emit_state(
        "sensor.weather_condition",
        {
            "domain": "sensor",
            "value": snap.condition,
            "device_class": "weather_condition",
        },
        extra=meta,
    )


async def _poll_loop(interval_secs: float) -> None:
    while True:
        await asyncio.sleep(interval_secs)
        try:
            snap = await _fetch_snapshot()
            await _emit_snapshot(snap)
        except Exception as exc:  # noqa: BLE001
            print(f"weather poll error: {exc}", file=sys.stderr, flush=True)


@app.on_init
async def handle_init(config: dict[str, Any], _secrets: dict[str, str]) -> None:
    global _config, _demo_backend, _poll_task
    _config = dict(config)
    area_id = str(config.get("area_id") or "outdoor")
    loc = str(config.get("location_name") or "Beijing")
    interval = max(5.0, float(config.get("poll_interval_secs") or 600))
    _demo_backend = DemoWeatherBackend(loc) if bool(config.get("demo_mode", False)) else None

    try:
        snap = await _fetch_snapshot()
    except Exception as exc:  # noqa: BLE001
        print(
            f"initial weather fetch failed ({exc}); falling back to demo snapshot until next poll",
            file=sys.stderr,
            flush=True,
        )
        snap = DemoWeatherBackend(loc).fetch()

    meta = _build_meta(snap)
    await app.register_entities(
        device={
            "id": "open_meteo_weather",
            "name": f"Weather ({loc})",
            "area_id": area_id,
        },
        entities=[
            {
                "entity_id": "sensor.weather_temperature",
                "name": f"{loc} Temperature",
                "area_id": area_id,
                "state": {
                    "domain": "sensor",
                    "value": snap.temperature_c,
                    "unit": "°C",
                    "device_class": "temperature",
                },
                "extra": meta,
                "custom_actions": [
                    {"name": "refresh", "description": "Fetch latest weather immediately"}
                ],
            },
            {
                "entity_id": "sensor.weather_apparent_temp",
                "name": f"{loc} Feels Like",
                "area_id": area_id,
                "state": {
                    "domain": "sensor",
                    "value": snap.apparent_temp_c,
                    "unit": "°C",
                    "device_class": "apparent_temperature",
                },
            },
            {
                "entity_id": "sensor.weather_humidity",
                "name": f"{loc} Humidity",
                "area_id": area_id,
                "state": {
                    "domain": "sensor",
                    "value": snap.humidity_pct,
                    "unit": "%",
                    "device_class": "humidity",
                },
            },
            {
                "entity_id": "sensor.weather_wind_speed",
                "name": f"{loc} Wind Speed",
                "area_id": area_id,
                "state": {
                    "domain": "sensor",
                    "value": snap.wind_speed_kmh,
                    "unit": "km/h",
                    "device_class": "wind_speed",
                },
            },
            {
                "entity_id": "sensor.weather_condition",
                "name": f"{loc} Condition",
                "area_id": area_id,
                "state": {
                    "domain": "sensor",
                    "value": snap.condition,
                    "device_class": "weather_condition",
                },
                "extra": meta,
            },
        ],
    )
    await _emit_snapshot(snap)
    _poll_task = asyncio.create_task(_poll_loop(interval))


@app.on_command()
async def handle_command(
    entity_id: str, action: str, _params: dict[str, Any]
) -> dict[str, Any]:
    if action != "refresh":
        raise ValueError(f"unsupported action '{action}' on '{entity_id}'")
    snap = await _fetch_snapshot()
    await _emit_snapshot(snap)
    return {
        "ok": True,
        "temperature_c": snap.temperature_c,
        "condition": snap.condition,
        "provider": snap.source,
    }


@app.on_shutdown
async def handle_shutdown() -> None:
    if _poll_task is not None:
        _poll_task.cancel()


if __name__ == "__main__":
    app.run()
