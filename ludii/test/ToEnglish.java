import java.io.File;
import java.util.*;
import java.util.function.Supplier;

import game.Game;
import game.rules.Rules;
import game.rules.phase.Phase;
import other.translation.LanguageUtils;
import other.GameLoader;

/**
 * Prints Ludii's own English description of a .lud file, from the ludemes'
 * toEnglish() methods. It is the baseline for ludii/describe.mjs.
 *
 * It assembles the text as Game.toEnglish() and Rules.toEnglish() do, in the
 * same order and format. The one difference is that it translates each part on
 * its own and, where Ludii throws, prints the error in its place: called whole,
 * Game.toEnglish() throws on this game, because Result.toEnglish() handles only
 * win, loss and draw, not (payoffs).
 *
 * Usage: java ToEnglish game.lud [Players/N] > out.txt
 */
public class ToEnglish
{
	static Game g;

	static String safe(final Supplier<String> f)
	{
		try
		{
			return f.get();
		}
		catch (final Exception e)
		{
			return "[toEnglish failed: " + e.getClass().getSimpleName() + ": " + e.getMessage() + "]";
		}
	}

	static String cap(final String s) { return s.substring(0, 1).toUpperCase() + s.substring(1); }

	public static void main(final String[] a) throws Exception
	{
		final List<String> options = a.length > 1 ? Arrays.asList(a[1]) : new ArrayList<>();
		g = GameLoader.loadGameFromFile(new File(a[0]), options);

		// As Game.toEnglish().
		String players = safe(() -> g.players().toEnglish(g));
		players = LanguageUtils.NumberAsText(g.players().count(), "player", "players") + (players.isEmpty() ? "" : ": (" + players + ")");
		final String equipment = safe(() -> g.equipment().toEnglish(g));
		final String turns = g.isSimultaneousMoveGame() ? "Players moves at the same time." : "Players take turns moving.";

		// As Rules.toEnglish().
		final Rules r = g.rules();
		String text = "";
		if (r.start() != null)
		{
			String start = "";
			for (final var rule : r.start().rules())
			{
				final String s = safe(() -> rule.toEnglish(g));
				if (!s.isEmpty())
					start += "\n     " + cap(s);
			}
			if (!start.isEmpty())
				text += "Setup:" + start + ".";
		}
		String phases = "";
		for (final Phase phase : r.phases())
		{
			final String s = safe(() -> phase.play().toEnglish(g));
			if (!s.isEmpty())
				phases += (phases.isEmpty() ? "" : " ") + s;
		}
		if (!phases.isEmpty())
			text += (text.isEmpty() ? "" : "\n") + "Rules: \n     " + cap(phases) + ".";
		if (r.end() != null)
		{
			String end = "";
			for (final var rule : r.end().endRules())
			{
				final String s = safe(() -> rule.toEnglish(g));
				if (!s.isEmpty())
					end += (end.isEmpty() ? "" : " ") + s;
			}
			if (!end.isEmpty())
				text += (text.isEmpty() ? "" : "\n") + "Aim: \n     " + cap(end) + ".";
		}

		System.out.print(String.format("The game \"%s\" is played by %s %s\n%s\n%s\n\n", g.name(), players, equipment, turns, text));
	}
}
