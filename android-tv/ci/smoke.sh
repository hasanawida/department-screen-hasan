#!/usr/bin/env bash
# בדיקה אוטומטית באמולטור Android TV: התקנה, מסך החיבור, ומסך של מחלקה (בתצוגה מקדימה, בלי חיבור).
# צילומי המסך והלוג נשמרים בתיקייה shots ונדחפים לענף tv-ci.
set -x
mkdir -p shots
adb install -r ottrix-tv.apk 2>&1 | tee shots/install.txt
adb logcat -c
adb shell am start -n com.ottrix.tv/.MainActivity
sleep 25
adb exec-out screencap -p > shots/1-pairing.png

adb shell am start -n com.ottrix.tv/.MainActivity --es test_path "/display/vatikim-b?preview=1"
sleep 50
adb exec-out screencap -p > shots/2-board.png

# השומר בודק כל חצי דקה — מחכים שירוץ כמה פעמים, ובודקים שהדף לא נטען מחדש בלי סיבה
sleep 70
adb exec-out screencap -p > shots/3-board-later.png

# לחיצה קצרה על OK: פרטי המכשיר
adb shell input keyevent KEYCODE_DPAD_CENTER
sleep 3
adb exec-out screencap -p > shots/4-device-info.png

adb shell pidof com.ottrix.tv > shots/pid.txt 2>&1 || echo "not running" > shots/pid.txt
adb shell dumpsys package com.ottrix.tv | grep -E "versionName|versionCode|targetSdk" > shots/package.txt || true
adb shell dumpsys webviewupdate | head -20 > shots/webview.txt || true
adb logcat -d -v time > shots/logcat-all.txt
grep -E "OttrixTV|FATAL|AndroidRuntime|chromium.*(Uncaught|Error)" shots/logcat-all.txt | tail -300 > shots/logcat.txt || true
exit 0
