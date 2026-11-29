import java.io.File;
import java.util.*;

import game.Game;
import game.types.board.SiteType;
import main.collections.FastArrayList;
import other.GameLoader;
import other.context.Context;
import other.move.Move;
import other.trial.Trial;

/**
 * Checks hidden information in random 4-player games: during play each player
 * sees only their own objective and none of the undealt cards; at the end, all.
 * Usage: java Hid game.lud
 */
public class Hid
{
	public static void main(final String[] a)
	{
		final Game g = GameLoader.loadGameFromFile(new File(a[0]), Arrays.asList("Players/4"));
		final int N = 4;
		int bad = 0;
		for (int gi = 0; gi < 50; gi++)
		{
			final Trial t = new Trial(g); final Context c = new Context(g, t); g.start(c);
			final Random r = new Random(gi);
			int step = 0;
			while (!t.over())
			{
				final FastArrayList<Move> ms = g.moves(c).moves();
				g.apply(c, ms.get(r.nextInt(ms.size()))); step++;
				final var cs = c.containerState(0);
				if (t.over() || step % 50 != 1) continue;
				for (int p = 1; p <= N; p++)
					for (int q = 1; q <= N; q++)
						if (cs.isHiddenWhat(q, 648 + 60 * (p - 1), 0, SiteType.Cell) != (p != q)) { bad++; System.out.println("g" + gi + ": objective " + p + " hidden from " + q + " = " + (p == q)); }
				for (int s = 196; s < 203; s++)
					for (int q = 1; q <= N; q++)
						if (cs.what(s, SiteType.Cell) != 0 && !cs.isHiddenWhat(q, s, 0, SiteType.Cell)) { bad++; System.out.println("g" + gi + ": undealt card visible to " + q); }
			}
			final var cs = c.containerState(0);
			for (int q = 1; q <= N; q++)
			{
				for (int p = 1; p <= N; p++) if (cs.isHiddenWhat(q, 648 + 60 * (p - 1), 0, SiteType.Cell)) { bad++; System.out.println("g" + gi + " end: objective " + p + " still hidden from " + q); }
				for (int s = 196; s < 203; s++) if (cs.isHiddenWhat(q, s, 0, SiteType.Cell)) { bad++; System.out.println("g" + gi + " end: undealt card still hidden"); }
			}
		}
		System.out.println("hidden-information problems: " + bad);
	}
}
