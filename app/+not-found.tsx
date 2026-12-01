import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

export default function NotFoundScreen() {
  const { isDark } = useTheme();
  return (
    <>
      <Stack.Screen options={{
        title: 'Oops!',
        contentStyle: { backgroundColor: isDark ? '#0B1220' : '#F8F9FA' },
        headerStyle: { backgroundColor: isDark ? '#0B1220' : '#FFFFFF' },
        headerTintColor: isDark ? '#F3F4F6' : '#1C1C1E',
      }} />
      <View style={[styles.container, isDark && { backgroundColor: '#0B1220' }]}>
        <Text style={[styles.text, isDark && { color: '#F3F4F6' }]}>This screen doesn&apos;t exist.</Text>
        <Link href="/" style={[styles.link, isDark && { color: '#60A5FA' }]}>
          <Text style={isDark ? { color: '#60A5FA' } : undefined}>Go to home screen!</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  text: {
    fontSize: 20,
    fontWeight: 600,
  },
  link: {
    marginTop: 15,
    paddingVertical: 15,
  },
});
