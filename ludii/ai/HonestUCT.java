import game.Game;
import other.AI;
import other.context.Context;
import other.context.InformationContext;
import other.move.Move;
import search.mcts.MCTS;

/**
 * UCT that searches only what its player can see.
 *
 * Ludii's (set Hidden ...) affects what the GUI shows, but the stock AIs search
 * the real game state, so they know every hidden objective. This wrapper hands
 * MCTS an InformationContext for its own seat, which blanks out what that player
 * may not see (approach from Noah Morris, "Hiding Information From The AIs", 2023,
 * after Victor Putrich's MCTSStoHI). Compile it against Ludii.jar and load it in the
 * Ludii app with "From JAR" in the agent selection menu.
 */
public class HonestUCT extends AI
{
	private int player = -1;
	private MCTS uct;

	public HonestUCT()
	{
		this.friendlyName = "Honest UCT";
	}

	@Override
	public Move selectAction(final Game game, final Context context, final double maxSeconds, final int maxIterations, final int maxDepth)
	{
		return uct.selectAction(game, new InformationContext(context, player), maxSeconds, maxIterations, maxDepth);
	}

	@Override
	public void initAI(final Game game, final int playerID)
	{
		this.player = playerID;
		uct = MCTS.createUCT();
		uct.setWantsCheatRNG(false);
		uct.initAI(game, playerID);
	}

	@Override
	public boolean supportsGame(final Game game)
	{
		return game.isAlternatingMoveGame();
	}
}
