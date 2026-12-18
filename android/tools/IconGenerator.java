import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import javax.imageio.ImageIO;

/** Draws the legacy launcher icons (Android 7.1 and older) from the same logo as the website. */
public class IconGenerator {
    private static final Color FOREST = new Color(0x1B, 0x4D, 0x3E);
    private static final Color CREAM = new Color(0xFF, 0xF8, 0xEC);

    public static void main(String[] args) throws Exception {
        if (args.length != 1) {
            System.err.println("Usage: IconGenerator <res-directory>");
            System.exit(1);
        }
        Path res = Paths.get(args[0]);
        String[] dirs = {"mipmap-mdpi", "mipmap-hdpi", "mipmap-xhdpi", "mipmap-xxhdpi", "mipmap-xxxhdpi"};
        int[] sizes = {48, 72, 96, 144, 192};

        for (int i = 0; i < sizes.length; i++) {
            Path dir = res.resolve(dirs[i]);
            Files.createDirectories(dir);
            writePng(dir.resolve("ic_launcher.png"), draw(sizes[i], false));
            writePng(dir.resolve("ic_launcher_round.png"), draw(sizes[i], true));
        }
        System.out.println("Launcher icons written to " + res);
    }

    private static BufferedImage draw(int size, boolean round) {
        int scale = 8;
        int big = size * scale;
        BufferedImage large = new BufferedImage(big, big, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = large.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);

        double s = big;
        g.setColor(FOREST);
        if (round) {
            g.fill(new Ellipse2D.Double(0, 0, s, s));
        } else {
            double margin = s * 0.035;
            double side = s - (margin * 2);
            g.fill(new RoundRectangle2D.Double(margin, margin, side, side, s * 0.25, s * 0.25));
        }

        g.setColor(CREAM);
        g.setStroke(new BasicStroke((float) (s * 0.105), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        Path2D check = new Path2D.Double();
        check.moveTo(s * 0.28, s * 0.52);
        check.lineTo(s * 0.43, s * 0.66);
        check.lineTo(s * 0.73, s * 0.34);
        g.draw(check);
        g.dispose();

        BufferedImage out = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
        Graphics2D og = out.createGraphics();
        og.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        og.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        og.drawImage(large, 0, 0, size, size, null);
        og.dispose();
        return out;
    }

    private static void writePng(Path path, BufferedImage image) throws Exception {
        File file = path.toFile();
        if (!ImageIO.write(image, "png", file)) {
            throw new IllegalStateException("No PNG writer available");
        }
    }
}
