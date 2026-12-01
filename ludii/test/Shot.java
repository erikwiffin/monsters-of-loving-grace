import app.DesktopApp;
import app.loading.GameLoading;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;
import javax.swing.SwingUtilities;
import other.move.Move;

/** Opens a .lud in the Ludii desktop app, optionally plays N random moves, and saves a screenshot. */
public class Shot {
  public static void main(String[] a) throws Exception {
    final DesktopApp app = new DesktopApp();
    SwingUtilities.invokeAndWait(() -> app.createDesktopApp());
    Thread.sleep(4000);
    SwingUtilities.invokeAndWait(() -> GameLoading.loadGameFromFilePath(app, a[0]));
    Thread.sleep(5000);
    final int moves = a.length > 2 ? Integer.parseInt(a[2]) : 0;
    final java.util.Random r = new java.util.Random(7);
    for (int i = 0; i < moves; i++) {
      SwingUtilities.invokeAndWait(() -> {
        final var ctx = app.manager().ref().context();
        if (ctx.trial().over()) return;
        final var ms = ctx.game().moves(ctx).moves();
        app.manager().ref().applyHumanMoveToGame(app.manager(), ms.get(r.nextInt(ms.size())));
      });
      Thread.sleep(30);
    }
    Thread.sleep(3000);
    SwingUtilities.invokeAndWait(() -> {
      try {
        final var f = DesktopApp.frame();
        final BufferedImage img = new BufferedImage(f.getWidth(), f.getHeight(), BufferedImage.TYPE_INT_RGB);
        f.paint(img.getGraphics());
        ImageIO.write(img, "png", new File(a[1]));
      } catch (Exception e) { e.printStackTrace(); }
    });
    System.exit(0);
  }
}
