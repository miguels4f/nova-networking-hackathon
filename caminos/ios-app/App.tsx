import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

const CAMINOS_ORIGIN = 'https://caminos-production.up.railway.app';
const CAMINOS_SOURCE = { uri: `${CAMINOS_ORIGIN}/entrevista` };

function openExternalLink(url: string) {
  if (url.startsWith('https://')) {
    void Linking.openURL(url).catch(() => undefined);
  }
}

export default function App() {
  const [attempt, setAttempt] = useState(0);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="dark-content" />
        <WebView
          key={attempt}
          source={CAMINOS_SOURCE}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={({ url, isTopFrame, navigationType }) => {
            // Jitsi and Google both use frames inside the Caminos page.
            if (!isTopFrame || url === CAMINOS_ORIGIN || url.startsWith(`${CAMINOS_ORIGIN}/`)) {
              return true;
            }

            if (navigationType === 'click') openExternalLink(url);
            return false;
          }}
          onOpenWindow={({ nativeEvent }) => openExternalLink(nativeEvent.targetUrl)}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.centered]}>
              <ActivityIndicator accessibilityLabel="Cargando Caminos" color="#141b2d" />
            </View>
          )}
          renderError={() => (
            <View style={styles.centered}>
              <Text accessibilityRole="header" style={styles.title}>
                No se ha podido abrir Caminos
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAttempt((previous) => previous + 1)}
                style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
              >
                <Text style={styles.retryLabel}>Reintentar</Text>
              </Pressable>
            </View>
          )}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
    backgroundColor: '#ffffff',
  },
  title: { color: '#141b2d', fontSize: 20, fontWeight: '600', textAlign: 'center' },
  retry: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 8,
    backgroundColor: '#ffb81c',
  },
  pressed: { opacity: 0.75 },
  retryLabel: { color: '#141b2d', fontSize: 16, fontWeight: '600' },
});
