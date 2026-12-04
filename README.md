# react-native-nitro-fetch: every request fails on Android 8–11 with Cronet 500.x

A minimal React Native app that shows `react-native-nitro-fetch` failing **every** request on Android 8–11 once the app uses Cronet 500.x (`NitroFetch_cronetVersion=500.1.0`). It also fails on Android 12 and 13 phones that lack SDK extension S 7.

The same request through React Native's built-in `fetch` works on the same emulator, so the network is fine.

Issue: https://github.com/margelo/react-native-nitro-fetch/issues/367
Fix: https://github.com/margelo/react-native-nitro-fetch/pull/368

## Versions

| | |
|---|---|
| react-native | 0.88.1 |
| react-native-nitro-fetch | 1.11.0 (also reproduces on 1.6.0) |
| react-native-nitro-modules | 0.37.2 |
| Cronet | `NitroFetch_cronetVersion=500.1.0` in `android/gradle.properties` |

An app ends up on Cronet 500 as soon as another dependency needs it. For example, reCAPTCHA Enterprise Android SDK 18.9.4 depends on `org.chromium.net:cronet:500.1.0`. Mixing it with nitro-fetch's default `cronet-embedded:143.7445.0` fails `checkDuplicateClasses`, so the only way to build is to pin nitro-fetch to 500.1.0 as well.

## Steps

```sh
npm install
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a && cd ..
adb install android/app/build/outputs/apk/release/app-release.apk
```

Run it on:

1. An **Android 11 (API 30)** emulator, for example `system-images;android-30;google_apis;arm64-v8a`.
2. An **Android 14+** emulator, for comparison.

The app fetches `https://example.com/` once with nitro-fetch and once with the built-in `fetch`, and shows both results. The only changes from the React Native template are `App.tsx`, the `NitroFetch_cronetVersion` line, and the `ACCESS_NETWORK_STATE` permission in `AndroidManifest.xml` (without it the app crashed with a `SecurityException` on API 37).

## Result

| | Android 11 (API 30) | API 37 |
|---|---|---|
| nitro-fetch | **FAILED**: `NoClassDefFoundError: Failed resolution of: Landroid/net/http/HttpEngine;` | OK: HTTP 200, 577 bytes, 775 ms |
| built-in `fetch` | OK: HTTP 200, 577 bytes, 827 ms | OK: HTTP 200, 577 bytes, 688 ms |

<img src="screenshots/api30.png" width="300" alt="API 30: nitro-fetch fails"> <img src="screenshots/api37.png" width="300" alt="API 37: both work">

Logcat on API 30:

```
E/ReactNativeJS: 'Failed to create NitroFetch client', [Error: NitroFetch.createClient(...): java.lang.NoClassDefFoundError: Failed resolution of: Landroid/net/http/HttpEngine;
E/ReactNativeJS: 	at org.chromium.net.impl.HttpEngineNativeProvider.getVersion(org.chromium.net:cronet@@500.1.0:1)
E/ReactNativeJS: 	at com.margelo.nitro.nitrofetch.HybridNitroFetch$Companion.getEngine(HybridNitroFetch.kt:71)
E/ReactNativeJS: 	at com.margelo.nitro.nitrofetch.HybridNitroFetch.createClient(HybridNitroFetch.kt:22)
E/ReactNativeJS: 	at com.margelo.nitro.nitrofetch.HybridNitroFetch.createClient(HybridNitroFetch.kt:17)
E/ReactNativeJS: 	at com.facebook.jni.NativeRunnable.run(Native Method)
E/ReactNativeJS: 	...
E/ReactNativeJS: Caused by: java.lang.ClassNotFoundException: android.net.http.HttpEngine
I/ReactNativeJS: REPRO nitro-fetch: FAILED: NitroFetch.createClient(...): java.lang.NoClassDefFoundError: Failed resolution of: Landroid/net/http/HttpEngine;
I/ReactNativeJS: REPRO built-in fetch: OK: HTTP 200, 577 bytes, 827 ms
```

If you remove `NitroFetch_cronetVersion=500.1.0`, so the build uses the default 143.7445.0, nitro-fetch works on API 30.

## Cause

Cronet 500 adds `HttpEngine-Native-Provider` to `CronetProvider.getAllProviders()` on **every** device. On phones that lack `android.net.http.HttpEngine` it is disabled. Cronet 143 never listed it.

Cronet's documentation for [`getAllProviders`](https://developer.android.com/develop/connectivity/cronet/reference/org/chromium/net/CronetProvider) says: *"The providers are returned in no particular order. Some of the returned providers may be in a disabled state and should be enabled by the invoker. See `isEnabled`."*

`HybridNitroFetch.getEngine()` calls the HttpEngine provider without checking `isEnabled()`, in two places:

1. **Logging every provider's version** (`HybridNitroFetch.kt:71`). It logs `"Cronet provider: ${it.name} v=${it.version}"` for each provider. `HttpEngineNativeProvider.getVersion()` is just `HttpEngine.getVersionString()`, so it throws `NoClassDefFoundError` before a provider is even chosen. This is the frame in the stack trace above.
2. **Choosing a provider** (`HybridNitroFetch.kt:72`). It takes `providers.firstOrNull { it.name.contains("Native", ignoreCase = true) }`. In Cronet 500 that matches `HttpEngine-Native-Provider`. Its `createBuilder()` runs `new android.net.http.HttpEngine.Builder(context)`, which throws the same error. The app-packaged provider is named `App-Packaged-Cronet-Provider` and doesn't match, so with Cronet 143 nothing matched and `CronetEngine.Builder(context)` chose an enabled provider.

`HybridNitroCronet.kt:48` uses the same name match.

The engine is never cached after the failure, so every later request throws again.

HttpEngine exists only when `SDK_INT >= 30 && SdkExtensions.getExtensionVersion(S) >= 7`: Android 14+, or Android 11–13 with recent mainline updates. Android 8–10 never has it.

## Fix

https://github.com/margelo/react-native-nitro-fetch/pull/368 skips disabled providers:

```diff
-        providers.forEach { NitroLogger.i("NitroFetch", "Cronet provider: ${it.name} v=${it.version}") }
-        val nativeProvider = providers.firstOrNull { it.name.contains("Native", ignoreCase = true) }
+        providers.forEach { NitroLogger.i("NitroFetch", "Cronet provider: ${it.name} enabled=${it.isEnabled} v=${if (it.isEnabled) it.version else "-"}") }
+        val nativeProvider = providers.firstOrNull { it.isEnabled && it.name.contains("Native", ignoreCase = true) }
```

`HybridNitroCronet.kt` gets the same `isEnabled` check. With it applied to 1.11.0, API 30 falls back to `CronetEngine.Builder(app)` and works, and API 37 still uses `HttpEngine-Native-Provider`.

Related: https://github.com/margelo/react-native-nitro-fetch/issues/353, which reports the same provider choice from a security angle.
