#include <Arduino.h>
#include "transport.h"
#include "esp_system.h"
#include <Wire.h>          // the shared driver library needs Wire on the include path
#include "pins.h"
#include "modules/shared/atech_helpers.h"
#include "modules/display/st7735_tft.h"
#include "modules/audio/microphone.h"
#include "modules/input/button.h"
#include "modules/led/neopixel.h"

ST7735_TFT st7735_tft(PIN_ST7735_TFT_D, PIN_ST7735_TFT_B, PIN_ST7735_TFT_C, PIN_ST7735_TFT_A);
Microphone microphone(PIN_MICROPHONE_A, PIN_MICROPHONE_B, PIN_MICROPHONE_C, PIN_MICROPHONE_D);
ButtonModule button_module(PIN_BUTTON_MODULE_A, PIN_BUTTON_MODULE_B);
NeoPixelGrid neopixel_grid(PIN_NEOPIXEL_GRID_A, PIN_NEOPIXEL_GRID_B);

// ---- detection state ----
// Normal flow is a steady hiss; a tap or knock is a sudden burst that stands
// out from it. Each 32 ms chunk of sound is high-passed (to drop rumble) and
// split into 8 slices of 4 ms. An event fires when the loudest slice rises
// well above the learned flow level. The flow level keeps adapting slowly
// while nothing is happening, so changes in the normal flow are absorbed.
static float flowLevel = NAN;        // learned background (flow) level
static float factor = 3.0f;          // event: slice > flow*factor + margin
static float margin = 40.0f;
static float lastSlice = 0;          // loudest 4 ms slice of the latest chunk
static float lastChunk = 0;          // whole-chunk level
static float lastCrest = 0;          // slice / chunk average: high = sharp tap
static bool detected = false;        // an event is showing
static bool eventLoud = false;       // the sound is above threshold right now
static uint32_t lastLoudMs = 0;
static uint32_t eventStartMs = 0;
static uint32_t flashMs = 400;       // how long the light stays on after the sound
static uint32_t eventCount = 0;
static uint32_t tapCount = 0;
static float lastEventSlice = 0;

static bool calibrating = false;
static uint32_t calStart = 0;
static double calSum = 0;
static uint32_t calN = 0;

// Larm från ett annat kort på samma rörsystem (dashboarden skickar actionen "peer_alert" med kortets namn)
static uint32_t peerUntil = 0;
static char peerFrom[8] = "";
static bool peerShown = false;
static bool peerActive() { return (int32_t)(peerUntil - millis()) > 0; }

static bool streaming = true;
static bool pressed = false;
static EveryTimer sampleTimer, reportTimer, drawTimer;
static int16_t sbuf[Microphone::BUFFER_SAMPLES];
static int16_t lastFirst[4] = {0, 0, 0, 0};

static const char* resetReasonStr() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "POWERON";
    case ESP_RST_EXT: return "EXT";
    case ESP_RST_SW: return "SOFTWARE";
    case ESP_RST_PANIC: return "PANIC";
    case ESP_RST_INT_WDT: return "INT_WDT";
    case ESP_RST_TASK_WDT: return "TASK_WDT";
    case ESP_RST_WDT: return "WDT";
    case ESP_RST_BROWNOUT: return "BROWNOUT";
    case ESP_RST_DEEPSLEEP: return "DEEPSLEEP";
    default: return "UNKNOWN";
  }
}

static void startCalibration() {
  calibrating = true;
  calStart = millis();
  calSum = 0;
  calN = 0;
  Serial.println("{\"type\":\"calibration\",\"payload\":{\"state\":\"started\",\"seconds\":2}}");
}

static float threshold() {
  if (isnan(flowLevel)) return NAN;
  return flowLevel * factor + margin;
}

// Analyse the latest chunk; returns false if it is the same chunk as last time.
static bool analyseChunk() {
  int n = microphone.getSamples(sbuf, Microphone::BUFFER_SAMPLES);
  if (n < 128) return false;
  if (sbuf[0] == lastFirst[0] && sbuf[1] == lastFirst[1] && sbuf[2] == lastFirst[2] && sbuf[3] == lastFirst[3]) return false;
  for (int i = 0; i < 4; i++) lastFirst[i] = sbuf[i];
  const int slices = 8;
  int len = n / slices;
  double total = 0;
  float maxSlice = 0;
  for (int k = 0; k < slices; k++) {
    double e = 0;
    int base = k * len;
    for (int i = (k == 0 ? 1 : 0); i < len; i++) {
      float d = (float)sbuf[base + i] - (float)sbuf[base + i - 1];   // high-pass
      e += d * d;
    }
    total += e;
    float r = sqrtf((float)(e / len));
    if (r > maxSlice) maxSlice = r;
  }
  lastChunk = sqrtf((float)(total / (len * slices)));
  lastSlice = maxSlice;
  lastCrest = lastChunk > 1 ? maxSlice / lastChunk : 0;
  return true;
}

static void setLights() {
  if (calibrating) { button_module.setColor(255, 160, 0); neopixel_grid.setAll(255, 160, 0); }
  else if (detected) { button_module.setColor(255, 0, 0); neopixel_grid.setAll(255, 0, 0); }
  else if (peerActive()) { button_module.setColor(200, 0, 255); neopixel_grid.setAll(200, 0, 255); }   // lila: det andra kortet hörde ljud
  else { button_module.setColor(0, 255, 0); neopixel_grid.clear(); neopixel_grid.setPixel(4, 0, 60, 0); }
  button_module.on();
  neopixel_grid.show();
}

// Portrait 80x160, top toward the board's top edge (setRotation(2) on the left column).
static void drawScreen() {
  st7735_tft.clear();
  bool peer = !calibrating && !detected && peerActive();
  uint16_t stateCol = calibrating ? ST7735_TFT::COLOR_YELLOW
                    : detected ? ST7735_TFT::COLOR_RED
                    : peer ? ST7735_TFT::COLOR_MAGENTA : ST7735_TFT::COLOR_GREEN;
  st7735_tft.fillRect(0, 0, 80, 26, stateCol);
  const char* label = calibrating ? "LEARN.." : detected ? "TAP!" : peer ? "PIPE!" : "FLOW OK";
  st7735_tft.displayText(label, 4, 6, 2, ST7735_TFT::COLOR_BLACK);

  st7735_tft.displayText(peer ? String("FROM ") + peerFrom : String("LEVEL"), 4, 34, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.displayText(String((int)lastSlice), 4, 44, 2, ST7735_TFT::COLOR_CYAN);

  float thr = threshold();
  float full = isnan(thr) ? 3000.0f : thr * 2.0f;
  int barW = (int)constrain(lastSlice / full * 72.0f, 0.0f, 72.0f);
  st7735_tft.drawLine(4, 66, 76, 66, ST7735_TFT::COLOR_BLUE);
  st7735_tft.fillRect(4, 68, barW, 10, detected ? ST7735_TFT::COLOR_RED : ST7735_TFT::COLOR_GREEN);
  if (!isnan(thr)) st7735_tft.fillRect(4 + 36, 66, 2, 14, ST7735_TFT::COLOR_YELLOW);  // threshold mark

  st7735_tft.displayText("FLOW", 4, 88, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.displayText(isnan(flowLevel) ? String("--") : String((int)flowLevel), 4, 98, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.displayText("TAPS", 4, 112, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.displayText(String((unsigned)tapCount), 4, 122, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.displayText("ALL EVENTS", 4, 136, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.displayText(String((unsigned)eventCount), 4, 146, 1, ST7735_TFT::COLOR_WHITE);
  st7735_tft.display();
}

static void printSettings() {
  Serial.printf("{\"type\":\"settings\",\"payload\":{\"factor\":%.2f,\"margin\":%.0f,\"flash_ms\":%u}}\n", factor, margin, (unsigned)flashMs);
}

void setup() {
  Serial.setRxBufferSize(8192);
  Serial.begin(115200);
  Serial.setTxTimeoutMs(0);
  p2p_transport_setup();
  st7735_tft.begin();
  st7735_tft.setRotation(2);
  microphone.begin();
  button_module.begin();
  neopixel_grid.begin();

  startCalibration();   // learn the normal flow noise on power-up
  setLights();
  drawScreen();

  Serial.printf("{\"type\":\"boot\",\"payload\":{\"reset_reason\":\"%s\",\"free_heap\":%u,\"modules\":["
                "{\"instance\":\"st7735_tft\",\"module\":\"st7735_tft\",\"ok\":true,\"detectable\":false},"
                "{\"instance\":\"microphone\",\"module\":\"microphone\",\"ok\":true,\"detectable\":false},"
                "{\"instance\":\"button_module\",\"module\":\"button_module\",\"ok\":true,\"detectable\":false},"
                "{\"instance\":\"neopixel_grid\",\"module\":\"neopixel_grid\",\"ok\":true,\"detectable\":false}]}}\n",
                resetReasonStr(), (unsigned)ESP.getFreeHeap());
}

void loop() {
  p2p_transport_loop();

  button_module.update();
  pressed |= button_module.wasPressed();

  P2PCommand cmd;
  while (p2p_next_command(&cmd)) {
    if (strcmp(cmd.action, "calibrate") == 0) {
      startCalibration();
      setLights();
    } else if (strcmp(cmd.action, "sensitivity") == 0) {
      float f = atof(cmd.value);
      if (f >= 1.2f && f <= 30.0f) factor = f;
      printSettings();
    } else if (strcmp(cmd.action, "margin") == 0) {
      float m = atof(cmd.value);
      if (m >= 0 && m <= 20000) margin = m;
      printSettings();
    } else if (strcmp(cmd.action, "flash") == 0) {
      int h = atoi(cmd.value);
      if (h >= 50 && h <= 10000) flashMs = h;
      printSettings();
    } else if (strcmp(cmd.action, "stream") == 0) {
      streaming = !(strcmp(cmd.value, "off") == 0 || strcmp(cmd.value, "0") == 0 || strcmp(cmd.value, "false") == 0);
    } else if (strcmp(cmd.action, "peer_alert") == 0) {
      // ett annat kort på samma rör hörde ett knack: larma här också i 1,5 s
      peerUntil = millis() + 1500;
      strncpy(peerFrom, cmd.value, sizeof(peerFrom) - 1); peerFrom[sizeof(peerFrom) - 1] = 0;
      peerShown = true;
      setLights();
      drawScreen();
      Serial.printf("{\"type\":\"peer_alert\",\"payload\":{\"from\":\"%s\"}}\n", peerFrom);
    } else if (strcmp(cmd.action, "reset_count") == 0) {
      eventCount = 0; tapCount = 0;
    } else if (strcmp(cmd.action, "help") == 0) {
      Serial.println("{\"type\":\"help\",\"payload\":{\"commands\":[\"calibrate\",\"sensitivity <1.2-30, default 3, higher = less sensitive>\",\"margin <0-20000, default 40>\",\"flash <ms the light stays on, default 400>\",\"stream on|off\",\"reset_count\",\"peer_alert <namn på kortet som hörde ljudet>\"]}}");
    }
  }

  if (!sampleTimer.ready(8)) { delay(1); return; }

  if (pressed) {
    pressed = false;
    Serial.println("{\"type\":\"button\",\"payload\":{\"pressed\":true}}");   // dashboarden visar knapptrycket
    startCalibration();
    setLights();
  }

  uint32_t now = millis();
  bool fresh = analyseChunk();
  bool stateChanged = false;

  if (fresh) {
    if (calibrating) {
      calSum += lastChunk;
      calN++;
      if (now - calStart >= 2000) {
        calibrating = false;
        flowLevel = calN ? (float)(calSum / calN) : 0;
        detected = false;
        stateChanged = true;
        Serial.printf("{\"type\":\"calibration\",\"payload\":{\"state\":\"done\",\"flow_level\":%.0f,\"threshold\":%.0f}}\n", flowLevel, threshold());
      }
    } else if (!isnan(flowLevel)) {
      float thr = threshold();
      eventLoud = lastSlice > thr;
      if (eventLoud) {
        lastLoudMs = now;
        if (!detected) {
          detected = true;
          eventStartMs = now;
          eventCount++;
          bool tap = lastCrest >= 1.8f;
          if (tap) tapCount++;
          lastEventSlice = lastSlice;
          stateChanged = true;
          Serial.printf("{\"type\":\"tap_detected\",\"payload\":{\"kind\":\"%s\",\"level\":%.0f,\"flow_level\":%.0f,\"threshold\":%.0f,\"sharpness\":%.2f,\"count\":%u}}\n",
                        tap ? "tap" : "sound", lastSlice, flowLevel, thr, lastCrest, (unsigned)eventCount);
        }
        // a new sound that never stops is the new normal flow: absorb it after 10 s
        if (now - eventStartMs > 10000) flowLevel = flowLevel * 0.98f + lastChunk * 0.02f;
      } else {
        // only quiet chunks teach the flow level, so taps never raise it
        flowLevel = flowLevel * 0.99f + lastChunk * 0.01f;
      }
    }
  }

  if (detected && !eventLoud && now - lastLoudMs >= flashMs) {
    detected = false;
    stateChanged = true;
    Serial.printf("{\"type\":\"tap_ended\",\"payload\":{\"duration_ms\":%u}}\n", (unsigned)(now - eventStartMs));
  }

  if (peerShown && !peerActive()) { peerShown = false; stateChanged = true; }   // lila larmet är slut

  if (stateChanged) setLights();

  if (reportTimer.ready(100) && streaming) {
    float thr = threshold();
    Serial.printf("{\"type\":\"tube_sound\",\"payload\":{\"level\":%.0f,\"chunk\":%.0f,\"sharpness\":%.2f,\"flow_level\":%s,\"threshold\":%s,\"detected\":%s}}\n",
                  lastSlice, lastChunk, lastCrest,
                  isnan(flowLevel) ? "null" : String((int)flowLevel).c_str(),
                  isnan(thr) ? "null" : String((int)thr).c_str(),
                  detected ? "true" : "false");
  }

  if (stateChanged || drawTimer.ready(250)) drawScreen();
}
