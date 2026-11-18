import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { supabase } from '@/lib/supabase';

type User = { id: string; username: string };
type Action = 'Start' | 'Visit Complete' | 'End session';

const LOCATION_TIMEOUT_MS = 20000;

const formatIndianTime = (timestamp: string | number | Date) =>
  new Date(timestamp).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

const formatAddress = (p?: Location.LocationGeocodedAddress | null) => {
  if (!p) return null;
  const parts = [p.name, p.street, p.district, p.city, p.region, p.postalCode, p.country].filter(Boolean);
  return [...new Set(parts)].join(', ') || null;
};

// getCurrentPositionAsync can wait forever indoors / with a weak GPS signal.
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [active, setActive] = useState(false); // true after Start, until End session
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastMsg, setLastMsg] = useState('');
  const [booting, setBooting] = useState(true);
  const inFlight = useRef(false); // blocks a second tap before React re-renders the disabled state

  // Enter the app; resume the session state from the user's last logged action.
  const enter = useCallback(async (u: User) => {
    const { data, error } = await supabase
      .from('activity_log')
      .select('action')
      .eq('user_id', u.id)
      .order('recorded_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    setActive(!!data?.length && data[0].action !== 'End session');
    setUser(u);
    await AsyncStorage.setItem('user', JSON.stringify(u));
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user');
        if (saved) await enter(JSON.parse(saved));
      } catch {
        // Offline or stale data: fall back to the login screen instead of guessing the session state.
      }
      setBooting(false);
    })();
  }, [enter]);

  const run = async (task: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await task();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const signUp = () =>
    run(async () => {
      const username = name.trim();
      if (!username) return Alert.alert('Enter a username');
      const { data, error } = await supabase.from('users').insert({ username }).select().single();
      if (error) {
        const taken = error.code === '23505';
        return Alert.alert(
          taken ? 'Username already taken' : 'Error',
          taken ? 'Pick a different username (case matters).' : error.message,
        );
      }
      try {
        await enter({ id: data.id, username: data.username });
      } catch (e) {
        Alert.alert('Account created', 'But we could not open it: ' + (e as Error).message + '\nTry Sign in.');
      }
    });

  const signIn = () =>
    run(async () => {
      const username = name.trim();
      if (!username) return Alert.alert('Enter a username');
      const { data, error } = await supabase
        .from('users')
        .select('id, username')
        .eq('username', username)
        .maybeSingle();
      if (error) return Alert.alert('Error', error.message);
      if (!data) {
        return Alert.alert('User not found', 'Check the spelling and capitalisation, or create an account.');
      }
      try {
        await enter(data);
      } catch (e) {
        Alert.alert('Error', (e as Error).message);
      }
    });

  const signOut = async () => {
    await AsyncStorage.removeItem('user');
    setUser(null);
    setActive(false);
    setName('');
    setLastMsg('');
  };

  const record = (action: Action) =>
    run(async () => {
      if (!user) return;
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') throw new Error('Location permission is required.');
        if (!(await Location.hasServicesEnabledAsync())) throw new Error('Turn on location (GPS) and try again.');

        const pos = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          LOCATION_TIMEOUT_MS,
          'Could not get a GPS fix. Move to an open area and try again.',
        );
        const { latitude, longitude, accuracy } = pos.coords;

        let address: string | null = null;
        try {
          const [place] = await Location.reverseGeocodeAsync({ latitude, longitude });
          address = formatAddress(place);
        } catch {
          // Geocoder can fail or be rate limited; coordinates are still saved.
        }

        const { error } = await supabase.from('activity_log').insert({
          user_id: user.id,
          username: user.username,
          action,
          latitude,
          longitude,
          accuracy_m: accuracy,
          address,
        });
        if (error) throw new Error(error.message);

        if (action === 'Start') setActive(true);
        if (action === 'End session') setActive(false);
        setLastMsg(
          `${action} recorded at ${formatIndianTime(new Date())} IST\n${
            address || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
          }`,
        );
      } catch (e) {
        Alert.alert('Could not record ' + action, (e as Error).message);
      }
    });

  if (booting) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={s.screen}>
        <StatusBar style="dark" />
        <Text style={s.title}>Field Visit Tracker</Text>
        <TextInput
          style={s.input}
          placeholder="Username"
          autoCapitalize="none"
          autoCorrect={false}
          value={name}
          onChangeText={setName}
        />
        <Btn label="Sign in" onPress={signIn} disabled={busy} />
        <Btn label="Create account" onPress={signUp} disabled={busy} secondary />
        {busy && <ActivityIndicator style={{ marginTop: 16 }} />}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />
      <Text style={s.title}>Hello, {user.username}</Text>
      {!active ? (
        <Btn label="Start" onPress={() => record('Start')} disabled={busy} big />
      ) : (
        <>
          <Btn label="Visit Complete" onPress={() => record('Visit Complete')} disabled={busy} big />
          <Btn label="End session" onPress={() => record('End session')} disabled={busy} big danger />
        </>
      )}
      {busy && <Text style={s.hint}>Getting location…</Text>}
      {!!lastMsg && <Text style={s.hint}>{lastMsg}</Text>}
      <TouchableOpacity onPress={signOut} style={{ marginTop: 40 }} disabled={busy}>
        <Text style={s.link}>Sign out</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

type BtnProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  big?: boolean;
  danger?: boolean;
};

const Btn = ({ label, onPress, disabled, secondary, big, danger }: BtnProps) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    style={[s.btn, secondary && s.btnSecondary, big && s.btnBig, danger && s.btnDanger, disabled && { opacity: 0.5 }]}>
    <Text style={[s.btnText, secondary && { color: '#1a56db' }]}>{label}</Text>
  </TouchableOpacity>
);

const s = StyleSheet.create({
  screen: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '700', marginBottom: 28, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 14, fontSize: 18, marginBottom: 16 },
  btn: { backgroundColor: '#1a56db', borderRadius: 10, padding: 16, alignItems: 'center', marginBottom: 12 },
  btnBig: { paddingVertical: 26 },
  btnSecondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#1a56db' },
  btnDanger: { backgroundColor: '#c81e1e' },
  btnText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  hint: { textAlign: 'center', marginTop: 20, color: '#444', fontSize: 15 },
  link: { textAlign: 'center', color: '#1a56db', fontSize: 16 },
});
