import { useLocalSearchParams } from 'expo-router';
import { NewGameScreen } from '@/features/scoreboard/ScoreboardScreens';

export default function NewGameRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <NewGameScreen sessionId={id} />;
}
