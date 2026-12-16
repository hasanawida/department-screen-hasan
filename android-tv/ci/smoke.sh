#!/usr/bin/env bash
# בדיקה אוטומטית באמולטור Android TV: התקנה, מסך החיבור, מסך של מחלקה (בתצוגה מקדימה, בלי חיבור),
# עלייה מחדש אחרי קריסה, ועלייה לבד אחרי הפעלה מחדש של המכשיר (כמו אחרי הפסקת חשמל).
# צילומי המסך והלוגים נשמרים בתיקייה shots ונדחפים לענף tv-ci.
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

# פתיחה אוטומטית: מאשרים "הצגה מעל אפליקציות אחרות" (בטלוויזיה — מהתפריט של האפליקציה)
adb shell appops set com.ottrix.tv SYSTEM_ALERT_WINDOW allow

# "בית" בשלט: יוצאים מהאפליקציה — היא צריכה לחזור לבד אחרי דקה
adb shell input keyevent KEYCODE_HOME
sleep 8
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 > shots/resumed-after-home.txt
sleep 100
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 > shots/resumed-after-comeback.txt
adb exec-out screencap -p > shots/5a-after-home.png

# הטלוויזיה כובתה בשלט, ונדלקה על מסך הבית במקום על הלוח — הלוח צריך לחזור לבד
adb shell input keyevent KEYCODE_SLEEP
sleep 5
adb shell am start -a android.intent.action.MAIN -c android.intent.category.HOME > /dev/null
sleep 3
adb shell input keyevent KEYCODE_WAKEUP
sleep 8
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 > shots/resumed-after-wake.txt
sleep 100
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 > shots/resumed-after-wake-return.txt
adb exec-out screencap -p > shots/5b-after-wake.png

# קריסה: האפליקציה צריכה לעלות מחדש לבד
adb shell am start -n com.ottrix.tv/.MainActivity --ez selftest_crash true
sleep 25
adb shell pidof com.ottrix.tv > shots/pid-after-crash.txt 2>&1 || echo "not running" > shots/pid-after-crash.txt
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -3 > shots/resumed-after-crash.txt
adb exec-out screencap -p > shots/5-after-crash.png
adb logcat -d -v time > shots/logcat-before-reboot.txt

# הפעלה מחדש של המכשיר (כמו הפסקת חשמל): האפליקציה צריכה לעלות לבד
adb reboot
adb wait-for-device
for i in $(seq 1 100); do
  [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ] && break
  sleep 3
done
sleep 60
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -3 > shots/resumed-after-reboot.txt
adb exec-out screencap -p > shots/6-after-reboot.png
adb logcat -d -v time > shots/logcat-after-reboot.txt

cat shots/logcat-before-reboot.txt shots/logcat-after-reboot.txt > shots/logcat-all.txt
grep -E "OttrixTV|FATAL|AndroidRuntime|ActivityTaskManager.*(Background activity start|Abort background)|chromium.*(Uncaught|Error)" shots/logcat-all.txt | tail -400 > shots/logcat.txt || true
exit 0
