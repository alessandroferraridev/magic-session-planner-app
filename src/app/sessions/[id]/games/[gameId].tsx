import { useLocalSearchParams } from 'expo-router';
import { GameScreen } from '@/features/scoreboard/ScoreboardScreens';

export default function GameRoute() {
  const { id, gameId } = useLocalSearchParams<{ id: string; gameId: string }>();
  return <GameScreen sessionId={id} gameId={gameId} />;
}
