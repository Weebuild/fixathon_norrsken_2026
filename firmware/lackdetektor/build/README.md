# lackdetektor

Generated firmware for **Atech 14-Port Board** (`14port`).

## Modules

- **ST7735 TFT Color Display (160x80)** (`st7735_tft`) as `st7735_tft` on `port_2, port_3`
- **NeoPixel 3x3 Grid** (`neopixel`) as `neopixel_grid` on `port_7`
- **I2S MEMS Microphone (ICS-43434)** (`microphone`) as `microphone` on `port_9, port_10`
- **Button** (`button`) as `button_module` on `port_13`
- **AHT20 Temperature & Humidity Sensor** (`aht20`) as `aht20` on `port_14`

## Build & flash

This folder is generated. Change `project.yaml` one level up and run, from there:

```bash
atech build .
atech upload .
```

It is also a plain PlatformIO project (`pio run`, `pio run -t upload`), but
anything edited here is overwritten by the next `atech build`.
