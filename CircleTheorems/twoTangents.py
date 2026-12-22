from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        fontSize = 72
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, color = GREY)
        
        
        B = circle.point_at_angle(np.deg2rad(15))
        C = circle.point_at_angle(np.deg2rad(-85))
        
        B_label = MathTex("B", color = GREY).next_to(B, RIGHT, buff = 0.1)
        C_label = MathTex("C", color = GREY).next_to(C, DOWN, buff = 0.1)
        
        
        radius_vectorB = B - circle.get_center()
        perp_directionB = normalize(rotate_vector(radius_vectorB, PI/2))
        
        line_length = 15
        
        bStart = B - perp_directionB * line_length/2
        bEnd = B + perp_directionB * line_length/2
        
        b_intersection_line = Line(bStart, bEnd)
        
        
        
        radius_vectorC = C - circle.get_center()
        perp_directionC = normalize(rotate_vector(radius_vectorC, PI/2))
        
        line_length = 15
        
        cStart = C - perp_directionC * line_length/2
        cEnd = C + perp_directionC * line_length/2
        
        c_intersection_line = Line(cStart, cEnd)
        
        def line_intersection(line1, line2):
            """Return intersection point (x, y, 0) of two Manim Line objects"""
            p1, p2 = line1.get_start()[:2], line1.get_end()[:2]
            p3, p4 = line2.get_start()[:2], line2.get_end()[:2]

            # Line 1 represented as a1x + b1y = c1
            a1 = p2[1] - p1[1]
            b1 = p1[0] - p2[0]
            c1 = a1*p1[0] + b1*p1[1]

            # Line 2 represented as a2x + b2y = c2
            a2 = p4[1] - p3[1]
            b2 = p3[0] - p4[0]
            c2 = a2*p3[0] + b2*p3[1]

            determinant = a1*b2 - a2*b1

            if np.isclose(determinant, 0):
                # Lines are parallel (or coincident)
                return None

            x = (b2*c1 - b1*c2) / determinant
            y = (a1*c2 - a2*c1) / determinant
            return np.array([x, y, 0.0])
        
        A = line_intersection(c_intersection_line, b_intersection_line)
        A_label = MathTex("A", color = GREY).next_to(A, DR, buff = 0.1)
        
        
        # self.add(circle, c_intersection_line, b_intersection_line)
        
        B_line = Line(b_intersection_line.point_from_proportion(0.7), A, color = RED)
        C_line = Line(c_intersection_line.point_from_proportion(0.3), A, color = GREEN)


        # Two tangents meet
        shapeLabels = VGroup(A_label, B_label, C_label)
        self.add(circle)
        self.play(Create(C_line), Create(B_line), Write(shapeLabels), rate_func = smooth)
        self.wait(1)        
        
        # Point of intersection
        self.play(Indicate(A_label))
        self.wait(1)
        
        # to the circle
        self.play(Indicate(B_label), Indicate(C_label))
        self.wait(1)
        
        # Draw AO
        O_label = MathTex("O", color = GREY).next_to(circle.get_center(), LEFT)
        O_dot = Dot(circle.get_center(), radius = 0.05, color = GREY).move_to(circle.get_center())
        
        AO_line = Line(A, circle.get_center(), color = GREY)
        AO_label = MathTex("x", color = GREY).next_to(AO_line.get_center(), RIGHT)
        self.play(Create(AO_line),Create(O_dot), Write(O_label),  rate_func = smooth)
        self.wait(1)
        self.play(Write(AO_label))
        self.wait(1)
        
        # Draw BO
        BO_line = Line(B, circle.get_center(), color = GREY)
        
        self.play(Create(BO_line), rate_func = smooth)
        self.wait(1)
        
        # Draw CO
        CO_line = Line(C, circle.get_center(), color = GREY)
        
        self.play(Create(CO_line), rate_func = smooth)
        self.wait(1)
        
        # BO and CO = r
        radius_label_BO = MathTex("r", color = GREY).next_to(BO_line.get_center(), UP)
        radius_label_CO = MathTex("r", color = GREY).next_to(CO_line.get_center(), LEFT)
        
        BO_group = VGroup(BO_line, B_label, O_label)
        self.play(Indicate(BO_group))
        self.wait(1)
        CO_group = VGroup(CO_line, C_label, O_label)
        self.play(Indicate(CO_group))
        self.wait(1)
        self.play(Write(radius_label_BO), Write(radius_label_CO))
        self.wait(1)
        
        # Meet at 90
        OBA_angleLabel = RightAngle(BO_line, B_line, color = GREY, length=0.4)
        OCA_angleLabel = RightAngle(CO_line, C_line, color = GREY, length=0.4)
        
        
        # B Lines 
        endToB = Line(B_line.get_start(), B, color = GREY)
        BA_line = Line(B, A, color = RED)
        
        # C Lines
        endToC = Line(C_line.get_start(), C, color = GREY)
        CA_line = Line(C, A, color = GREEN)
        
        
        self.play(Indicate(BO_group))
        self.wait(1)
        self.play(Indicate(CO_group))
        self.wait(1)
        
        self.play(Create(endToB), rate_func = smooth)
        self.add(BA_line)
        self.remove(B_line)
        self.wait(1)
        BA_group = VGroup(BA_line, B_label, A_label)
        self.play(Indicate(BA_group))
        self.wait(1)
        
        
        self.play(Create(endToC), rate_func = smooth)
        self.add(CA_line)
        self.remove(C_line)
        self.wait(1)
        CA_group = VGroup(CA_line, C_label, A_label)
        self.play(Indicate(CA_group))
        self.wait(1)
        
        self.play(Create(OBA_angleLabel), Create(OCA_angleLabel), rate_func = smooth)
        self.wait(1)
        
        # Isolate ABOC 
        isolateOpacity = 0.15
        self.play(circle.animate.set_stroke(opacity = isolateOpacity),
                  endToB.animate.set_stroke(opacity = isolateOpacity),
                  endToC.animate.set_stroke(opacity = isolateOpacity), rate_func = smooth)
        
        self.wait(1)
        
        # Two right
        OBA_triangle = VGroup(BO_line, BA_line, AO_line, OBA_angleLabel, AO_label, O_label, B_label, A_label, radius_label_BO)
        OCA_triangle = VGroup(CO_line, CA_line, AO_line, OCA_angleLabel, AO_label, O_label, C_label, A_label, radius_label_CO)
        
        self.play(Indicate(OBA_triangle))
        self.wait(1)
        
        self.play(Indicate(OCA_triangle))
        self.wait(1)
        
        
        # Shared AO
        AO_group = VGroup(AO_label, AO_line, O_label, A_label)
        self.play(Indicate(AO_group))
        self.wait(1)
        
        # Tangents from a common point
        self.play(circle.animate.set_stroke(opacity = 1),
                  endToB.animate.set_stroke(opacity = 1),
                  endToC.animate.set_stroke(opacity = 1), rate_func = smooth)
        self.wait(1)
        
        finalLines = VGroup(BA_line, CA_line, B_label, C_label, A_label)
        self.play(Indicate(finalLines))
        self.wait(1)
        
        # Reset
        linesUncreate = VGroup(BO_line, BA_line, CO_line, CA_line, endToB, endToC, OBA_angleLabel, OCA_angleLabel, O_dot, AO_line)
        textUnwrite = VGroup(A_label, B_label, C_label, O_label, radius_label_BO, radius_label_CO, AO_label)
        self.play(Uncreate(linesUncreate), Unwrite(textUnwrite), rate_func = smooth)
        self.wait(1)
        self.remove(circle)
        
        # Equations
        BA_1 = MathTex("a^2+b^2=c^2", color = RED)
        BA_2 = MathTex("a^2=c^2-b^2", color = RED)
        BA_3 = MathTex("BA^2=x^2-r^2", color = RED)
        BA_4 = MathTex("BA=\sqrt{x^2-r^2}", color = RED)
        
        self.play(Write(BA_1), rate_func = smooth)
        self.play(TransformMatchingShapes(BA_1, BA_2), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(BA_2, BA_3), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(BA_3, BA_4), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(BA_4), rate_func = smooth)
        self.wait(1)
        
        CA_1 = MathTex("a^2+b^2=c^2", color = GREEN)
        CA_2 = MathTex("a^2=c^2-b^2", color = GREEN)
        CA_3 = MathTex("CA^2=x^2-r^2", color = GREEN)
        CA_4 = MathTex("CA=\sqrt{x^2-r^2}", color = GREEN)
        
        self.play(Write(CA_1), rate_func = smooth)
        self.play(TransformMatchingShapes(CA_1, CA_2), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(CA_2, CA_3), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(CA_3, CA_4), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(CA_4), rate_func = smooth)
        self.wait(1)