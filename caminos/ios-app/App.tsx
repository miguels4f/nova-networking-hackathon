import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

const CAMINOS_ORIGIN = 'https://caminos-production.up.railway.app';
const CAMINOS_SOURCE = { uri: `${CAMINOS_ORIGIN}/comunidad/` };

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
          onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
            // Jitsi and Google both use frames inside the Caminos page.
            if (!isTopFrame || url === CAMINOS_ORIGIN || url.startsWith(`${CAMINOS_ORIGIN}/`)) {
              return true;
            }

            // Anything else opens in Safari, including Google's sign-in: Google refuses to sign in inside an app's web
            // view, and the page collects the finished sign-in from the server when the person comes back.
            openExternalLink(url);
            return false;
          }}
          onOpenWindow={({ nativeEvent }) => openExternalLink(nativeEvent.targetUrl)}
          applicationNameForUserAgent="RoutesApp/1.0"
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.centered]}>
              <ActivityIndicator accessibilityLabel="Loading Routes" color="#066756" />
            </View>
          )}
          renderError={() => (
            <View style={styles.centered}>
              <Text accessibilityRole="header" style={styles.title}>
                Routes could not be opened
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAttempt((previous) => previous + 1)}
                style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
              >
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            </View>
          )}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#dcf8ec' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
    backgroundColor: '#ffffff',
  },
  title: { color: '#123737', fontSize: 20, fontWeight: '600', textAlign: 'center' },
  retry: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: '#066756',
  },
  pressed: { opacity: 0.75 },
  retryLabel: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
});
