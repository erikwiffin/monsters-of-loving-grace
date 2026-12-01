import java.io.File;
import java.nio.file.*;
import java.util.*;

import game.Game;
import game.types.board.SiteType;
import main.collections.FastArrayList;
import org.json.JSONObject;
import other.GameLoader;
import other.context.Context;
import other.move.Move;
import other.trial.Trial;

/**
 * Checks hidden information in random 4-player games. During play each player
 * sees their own objective, plus any they have read with Steal letters, and
 * none of the undealt cards; at the end everyone sees everything.
 * Usage: java Hid game.lud
 */
public class Hid
{
	public static void main(final String[] a) throws Exception
	{
		final JSONObject J = new JSONObject(new String(Files.readAllBytes(Paths.get(a[0].replace(".lud", ".layout.json")))));
		final int W = J.getInt("W"), players = J.getJSONObject("L").getInt("players"), pool = J.getJSONObject("L").getInt("pool");
		final int objCol = J.getJSONObject("COL").getInt("objective");
		final Game g = GameLoader.loadGameFromFile(new File(a[0]), Arrays.asList("Players/4"));
		final int N = 4;
		final int[] objective = new int[N + 1];
		for (int p = 1; p <= N; p++) objective[p] = players + 2 * W * (p - 1) + W + objCol;
		int bad = 0, reads = 0;
		for (int gi = 0; gi < 50; gi++)
		{
			final Trial t = new Trial(g); final Context c = new Context(g, t); g.start(c);
			final Random r = new Random(gi);
			final boolean[][] read = new boolean[N + 1][N + 1];   // read[q][p]: q has seen p's objective
			while (!t.over())
			{
				final FastArrayList<Move> ms = g.moves(c).moves();
				final Move m = ms.get(r.nextInt(ms.size()));
				final int mover = c.state().mover(), stepBefore = c.state().getValue("step");
				g.apply(c, m);
				if (stepBefore == 8)
					for (int p = 1; p <= N; p++) if (m.from() == objective[p]) { read[mover][p] = true; reads++; }
				if (t.over()) break;
				final var cs = c.containerState(0);
				for (int p = 1; p <= N; p++)
					for (int q = 1; q <= N; q++)
						if (cs.isHiddenWhat(q, objective[p], 0, SiteType.Cell) == (p == q || read[q][p]))
						{ bad++; if (bad < 10) System.out.println("g" + gi + ": objective " + p + " hidden from " + q + " = " + cs.isHiddenWhat(q, objective[p], 0, SiteType.Cell)); }
				for (int s = pool; s < pool + 7; s++)
					for (int q = 1; q <= N; q++)
						if (cs.what(s, SiteType.Cell) != 0 && !cs.isHiddenWhat(q, s, 0, SiteType.Cell)) { bad++; System.out.println("g" + gi + ": undealt card visible to " + q); }
			}
			final var cs = c.containerState(0);
			for (int q = 1; q <= N; q++)
			{
				for (int p = 1; p <= N; p++) if (cs.isHiddenWhat(q, objective[p], 0, SiteType.Cell)) { bad++; System.out.println("g" + gi + " end: objective " + p + " still hidden from " + q); }
				for (int s = pool; s < pool + 7; s++) if (cs.isHiddenWhat(q, s, 0, SiteType.Cell)) { bad++; System.out.println("g" + gi + " end: undealt card still hidden"); }
			}
		}
		System.out.println("hidden-information problems: " + bad + " (objectives read with Steal letters: " + reads + ")");
	}
}
