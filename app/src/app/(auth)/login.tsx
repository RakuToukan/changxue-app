import { Link } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button, ErrorBox, TextField } from '@/components/ui';
import { colors } from '@/theme/colors';

export default function Login() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true); setError('');
    try { await login(identifier.trim(), password); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 32, fontWeight: '800', color: colors.primary }}>ChàngXué 唱学</Text>
        <Text style={{ color: colors.textMuted }}>Belajar Mandarin dari lagu.</Text>
        {error ? <ErrorBox message={error} /> : null}
        <TextField label="Nama atau email" value={identifier} onChangeText={setIdentifier} />
        <TextField label="Kata sandi" secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={submit} />
        <Button title="Masuk" onPress={submit} loading={busy} disabled={!identifier || !password} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 4 }}>
          <Text style={{ color: colors.textMuted }}>Belum punya akun?</Text>
          <Link href="/register" style={{ color: colors.primary, fontWeight: '700' }}>Daftar</Link>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
