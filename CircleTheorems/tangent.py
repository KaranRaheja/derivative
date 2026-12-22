from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        fontSize = 72
        
        GREY = "#4B4E53"
        
        # 1) NumberPlane spanning -6..6 in both axes (no forced square aspect ratio)
        plane = NumberPlane(
            x_range=[-6, 6, 1],
            y_range=[-6, 6, 1],
            background_line_style={
                "stroke_opacity": 0},
            axis_config={"color": GREY, "stroke_width" : 10},
        )
        # Note: we do NOT call self.camera.frame.match_aspect_ratio(plane)
        # so the viewport aspect ratio remains the default.

        # 2) intersection point in coordinate space
        x0, y0 = 1.0, 2.0

        # 3) choose slopes for two perpendicular diagonals (m1 * m2 = -1)
        m1 = 1.0    # slope of first diagonal (y = x style)
        m2 = -1.0   # perpendicular slope

        # 4) endpoints at x = -6 and x = 6 for each line (compute corresponding y)
        x_min, x_max = -6.0, 6.0

        y1_start = m1 * (x_min - x0) + y0
        y1_end   = m1 * (x_max - x0) + y0

        y2_start = m2 * (x_min - x0) + y0
        y2_end   = m2 * (x_max - x0) + y0

        p1 = plane.c2p(x_min, y1_start)  # start point for line1 in scene coords
        p2 = plane.c2p(x_max, y1_end)    # end point   for line1
        q1 = plane.c2p(x_min, y2_start)  # start point for line2
        q2 = plane.c2p(x_max, y2_end)    # end point   for line2

        line1 = Line(p1, p2, color=RED, stroke_width=8)     # slope = 1 line
        line2 = Line(q1, q2, color=GREEN, stroke_width=8)  # slope = -1 line


        
        # Two lines which meet at 90 degrees
        
        perpendicularLine_angleLabel = RightAngle(line2, line1, stroke_width = 6, color = GREY).rotate(-PI/2, about_point=[x0, y0, 0])
        
        self.add(plane)
        self.play(Create(line1), Create(line2))
        self.wait(1)
        self.play(Create(perpendicularLine_angleLabel))
        self.wait(1)
        
        # Multiply both gradients
        line1_text = Tex(r"y = $m_1$x +$c_1$", color = RED, substrings_to_isolate = [r"$m_1$"], font_size=fontSize).next_to(line1.get_center(), UL)
        line2_text = Tex(r"y = $m_2$x +$c_2$", color = GREEN, substrings_to_isolate = [r"$m_2$"], font_size=fontSize).next_to(line2.get_center(), LEFT, buff = 0.5)
        
        m1_part = line1_text.get_part_by_tex(r"$m_1$")
        m2_part = line2_text.get_part_by_tex(r"$m_2$")

        
        self.play(Write(line1_text), Write(line2_text))
        self.wait(1)
        self.play(Indicate(m1_part), Indicate(m2_part))
        self.wait(1)
        
        # If you have a circle
        centre_coords = (-2, 0.5)
        intersectionPoint = np.array([6, -0.5, 0])
        circle = Circle(3, color= GREY, stroke_width = 8).move_to(plane.c2p(*centre_coords))
        
        P_point = circle.point_at_angle(np.deg2rad(60))
        
        radius_vector = P_point - circle.get_center()
        perp_direction = normalize(rotate_vector(radius_vector, PI/2))
        line_length = 15
        
        tangent_start = P_point - perp_direction * line_length/2
        tangent_end = P_point + perp_direction * line_length/2
               
        
        extended_line = Line(tangent_start, tangent_end, color=RED, stroke_width=8)

        
        
        
        
        
               
        # direction = P_point - intersectionPoint

        # direction = direction / np.linalg.norm(direction)

        # x_min, x_max = plane.x_range[0], plane.x_range[1]
        # y_min, y_max = plane.y_range[0], plane.y_range[1]

        # extend_length = max(x_max - x_min, y_max - y_min) * 1.5

        # start_point = np.array([6, -0.5, 0])
        # end_point   = intersectionPoint + direction * extend_length

        # extended_line = Line(start_point, end_point, color=GREY, stroke_width=8)
        
        radius_line = Line(plane.c2p(*centre_coords), P_point, color= GREEN, stroke_width = 8)
        
        
        
        self.play(Unwrite(line1_text), Unwrite(line2_text),
                  Uncreate(line1), Uncreate(line2),
                  Uncreate(perpendicularLine_angleLabel))
        self.wait(1)
        self.play(Create(circle))
        self.wait(1)
        
        self.play(Create(extended_line))
        self.wait(1)
        
        self.play(Create(radius_line))
        self.wait(1)
        # 90 degrees
        perpendicularLine_circle = Line(intersectionPoint, P_point, color = GREY, stroke_width = 8)
        newperpendicularLine_angleLabel = RightAngle(extended_line, radius_line, stroke_width = 6, length = 0.4, color = GREY).rotate(PI, about_point=P_point)
        
        self.play(Create(newperpendicularLine_angleLabel))
        self.wait(1)
        
        self.play(Uncreate(newperpendicularLine_angleLabel), Uncreate(radius_line))
        self.wait(1)
        
        
        # a and b
        O_label = MathTex("O", color = GREY, font_size=fontSize).next_to(circle.get_center(), LEFT)
        O_dot = Dot(circle.get_center(), 0.1, color = GREY)
        
        a_label_point = np.array([circle.get_center()[0], 0, 0])
        a_label = Tex(r"$a$", color = GREEN, font_size=fontSize).next_to(a_label_point, DOWN)
        a_line = DashedLine(circle.get_center(), a_label_point, color = GREEN, stroke_width = 5)
        
        b_label_point = np.array([0, circle.get_center()[1], 0])
        b_label = Tex(r"$b$", color = GREEN, font_size=fontSize).next_to(b_label_point, RIGHT)
        b_line = DashedLine(circle.get_center(), b_label_point, color = GREEN, stroke_width = 5)
        
        self.play(Write(O_label), Create(a_line), Create(O_dot))
        self.play(Write(a_label))
        self.play(Create(b_line))
        self.play(Write(b_label))
        self.wait(1)
        
        # Point of Tangency P
        P_label = MathTex("P", color = GREY).next_to(P_point, UP)
        
        xp_label_point = np.array([P_point[0], 0, 0])
        xp_label = Tex(r"$x_p$", color = RED, font_size=fontSize).next_to(xp_label_point, DOWN)
        xp_line = DashedLine(P_point, xp_label_point, color = RED, stroke_width = 5)
        
        yp_label_point = np.array([0, P_point[1], 0])
        yp_label = Tex(r"$y_p$", color = RED, font_size=fontSize).next_to(yp_label_point, RIGHT)
        yp_line = DashedLine(P_point, yp_label_point, color = RED, stroke_width = 5)
        
        
        
        self.play(Write(P_label), Create(xp_line))
        self.play(Write(xp_label))
        self.play(Create(yp_line))
        self.play(Write(yp_label))
        self.wait(1)
        
        # Eval at point P
        P_indicate = VGroup(P_label, xp_label, yp_label)
        self.play(Indicate(P_indicate))
        self.wait(1)
        
        
        # Draw PO
        radius_line = Line(P_point,plane.c2p(*centre_coords),  color= GREEN, stroke_width = 8)
        
        self.play(Create(radius_line))
        self.wait(1)
        
        # Reset
        textUnwrite = VGroup(P_label, O_label, a_label, b_label, xp_label, yp_label)
        self.play(Unwrite(textUnwrite), Uncreate(extended_line), Uncreate(circle),
                  Uncreate(xp_line), Uncreate(yp_line), Uncreate(a_line), Uncreate(b_line),
                  Uncreate(radius_line), Uncreate(O_dot))
        self.wait(1)
        
        # Text
        eqCircle = Tex(r"$(x-a)^2$+$(y-b)^2$=$r^2$", color = GREY)
        impDiff_1 = Tex(r"$\frac{d({(x-a)}^2) + {(x-a)}^2}{dx}$ = $\frac{d(r^2)}{dx}$", color = GREY)
        impDiff_2 = Tex(r"2(x-a)+2(y-b)$\frac{dy}{dx}$ = 0", color = GREY)
        
        impDiff_3 = Tex(r"2(y-b)$\frac{dy}{dx}$ = -2(x-a)", color = GREY)
        impDiff_4 = Tex(r"$\frac{dy}{dx}$ = $\frac{-2(x-a)}{2(y-b)}$", color = GREY)
        impDiff_5 = Tex(r"$\frac{dy}{dx}$ = -$\frac{(x-a)}{(y-b)}$", color = GREY)
        
        
        impDiff_6 = Tex(r"$\frac{dy}{dx}|_{(x_p, y_p)}$ = -$\frac{(x_p-a)}{(y_p-b)}$", color = GREY, substrings_to_isolate = [r"$x_p$", r"$y_p$"])
        impDiff_6.set_color_by_tex(r"$x_p$", color = RED)
        impDiff_6.set_color_by_tex(r"$y_p$", color = RED)
        
        eqRad = Tex(r"$\frac{y_2-y_1}{x_2-x_1}$", color = GREY)
        eqRadSub = Tex(r"$\frac{y_p-b}{x_p-a}$", color = GREY, substrings_to_isolate = [r"$x_p$", r"$y_p$", r"$a$", r"$b$"])
        eqRadSub.set_color_by_tex(r"$x_p$", color = RED)
        eqRadSub.set_color_by_tex(r"$y_p$", color = RED)
        eqRadSub.set_color_by_tex(r"$a$", color = GREEN)
        eqRadSub.set_color_by_tex(r"$b$", color = GREEN)
        
        strikeText = Tex(r"$\frac{y_p-b}{x_p-a} \times -\frac{(x_p-a)}{(y_p-b)}$", color = GREY, substrings_to_isolate = [r"$x_p$", r"$y_p$", r"$a$", r"$b$"])
        strikeText.set_color_by_tex(r"$x_p$", color = RED)
        strikeText.set_color_by_tex(r"$y_p$", color = RED)
        strikeText.set_color_by_tex(r"$a$", color = GREEN)
        strikeText.set_color_by_tex(r"$b$", color = GREEN)
          
          
        
        def strike_through(mob, color=BLUE, stroke_width=6):
            ul = mob.get_corner(UL)
            dr = mob.get_corner(DR)
            line = Line(ul, dr, stroke_width=stroke_width, color=color)
            return line
        
        self.remove(plane)
        
        self.play(Write(eqCircle))
        self.wait(1)
        self.play(TransformMatchingShapes(eqCircle, impDiff_1))
        self.wait(1)
        self.play(TransformMatchingShapes(impDiff_1, impDiff_2))
        self.wait(1)
        self.play(TransformMatchingShapes(impDiff_2, impDiff_3))
        self.wait(1)
        self.play(TransformMatchingShapes(impDiff_3, impDiff_4))
        self.wait(1)
        self.play(TransformMatchingShapes(impDiff_4, impDiff_5))
        self.wait(1)
        self.play(TransformMatchingShapes(impDiff_5, impDiff_6))
        self.wait(1)
        
        self.play(Unwrite(impDiff_6))
        self.wait(1)
        
        self.play(Write(eqRad))
        self.wait(1)
        self.play(TransformMatchingShapes(eqRad, eqRadSub))
        self.wait(1)
        self.play(TransformMatchingShapes(eqRadSub, strikeText))
        self.wait(1)

        self.play(Unwrite(strikeText))
        self.wait(1)
        
                
        minusOne = MathTex("=-1", color = GREY)
        self.play(Write(minusOne))
        self.wait(1)
        self.play(Unwrite(minusOne))
        self.wait(1)
        
        # Mulitply two gradients
        mulG = MathTex(r"m_1 \times m_2 = -1", color = GREY)
        self.play(Write(mulG))
        self.wait(1)
        self.play(Unwrite(mulG))