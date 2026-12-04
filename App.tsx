/**
 * Repro: react-native-nitro-fetch fails every request on Android 8-11 (and on Android 12/13
 * without SDK extension S 7) when the app uses Cronet 500.x. See README.md.
 *
 * Fetches the same URL with nitro-fetch and with React Native's built-in fetch, and shows both.
 *
 * @format
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Button, Platform, ScrollView, StatusBar, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { fetch as nitroFetch } from 'react-native-nitro-fetch';

const URL = 'https://example.com/';

async function run(doFetch: (url: string) => Promise<Response>): Promise<string> {
  const t0 = Date.now();
  try {
    const res = await doFetch(URL);
    const body = await res.text();
    return `OK: HTTP ${res.status}, ${body.length} bytes, ${Date.now() - t0} ms`;
  } catch (e: any) {
    return `FAILED: ${String(e?.message ?? e)}`;
  }
}

function App() {
  const [nitro, setNitro] = useState('running...');
  const [builtIn, setBuiltIn] = useState('running...');

  const runAll = useCallback(async () => {
    setNitro('running...');
    setBuiltIn('running...');
    const n = await run((u) => nitroFetch(u) as unknown as Promise<Response>);
    setNitro(n);
    console.log(`REPRO nitro-fetch: ${n}`);
    const b = await run((u) => fetch(u));
    setBuiltIn(b);
    console.log(`REPRO built-in fetch: ${b}`);
  }, []);

  useEffect(() => {
    runAll();
  }, [runAll]);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>nitro-fetch + Cronet 500.1.0</Text>
          <Text style={styles.line}>
            Android API level: {Platform.OS === 'android' ? String(Platform.Version) : 'n/a'}
          </Text>
          <Text style={styles.line}>GET {URL}</Text>
          <Text style={styles.label}>react-native-nitro-fetch</Text>
          <Text testID="nitro-result" style={styles.result}>{nitro}</Text>
          <Text style={styles.label}>built-in fetch</Text>
          <Text testID="builtin-result" style={styles.result}>{builtIn}</Text>
          <Button title="Fetch again" onPress={runAll} />
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 20, gap: 8 },
  title: { fontSize: 20, fontWeight: '600', marginBottom: 8 },
  line: { fontSize: 15 },
  label: { fontSize: 16, fontWeight: '600', marginTop: 12 },
  result: { fontSize: 14, fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo', marginBottom: 8 },
});

export default App;
