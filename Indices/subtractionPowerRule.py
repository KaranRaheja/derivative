from manim import *

class CreatePowers(Scene):
    def construct(self):
        
        # VARIABLES
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        
        # Multi together
        t1 = MathTex(r"a^m \div a^n", color = GREY, substrings_to_isolate=[r"a"])
        t1.set_color_by_tex(r"a", RED)
        
        t2 = MathTex(r"a^m \div a^n = a^{m-n}", color = GREY, substrings_to_isolate=[r"a"])
        t2.set_color_by_tex(r"a", RED)
                
        self.play(Write(t1), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t1, t2), rate_func = smooth)
        self.wait(1)
                
        
        # for i in [0, 4, 6]:
        #     t1[i].set_color(RED)
        
        # Simplifying 2^4
        t3 = MathTex(r"2^6 \div 2^3", color = GREY, substrings_to_isolate=[r"2"])
        t3.set_color_by_tex(r"2", RED)
        
        self.play(TransformMatchingShapes(t2, t3), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t3))
        self.wait(1)
        # numerator only
        t4 = MathTex(r"2^6", color=GREY, substrings_to_isolate=[r"2"])
        t4.set_color_by_tex("2", RED)
        
        t5 = MathTex(
            "2", r"\times", "2", r"\times", "2", r"\times", "2", r"\times", "2", r"\times", "2",
            color=GREY, substrings_to_isolate=[r"2"]
        )

        t5.set_color_by_tex(r"2", RED)
        
        two_indices = [i for i, m in enumerate(t5) if m.get_tex_string() == "2"]
       
        print(two_indices)
        
        self.play(TransformMatchingShapes(t4, t5), rate_func = smooth)
        self.wait(1)
        
        
        def cancel_line(target, color=RED, angle=PI/8):
            line = Line(
                target.get_left()-0.25,
                target.get_right()+0.25,
                stroke_color=color,
            ).rotate(angle).move_to(target)
            return line
        
        t56Line = cancel_line(t5[6])
        t58Line = cancel_line(t5[8])
        t510Line = cancel_line(t5[10])
        
        
        
        self.play(Create(t56Line), Create(t58Line), Create(t510Line), rate_func = smooth)
        self.wait(1)
        
        t6 = MathTex(
            "2", r"\times", "2", r"\times", "2",
            color=GREY, substrings_to_isolate=[r"2"]
        )
        t6.set_color_by_tex(r"2", RED)
        
        self.play(Uncreate(t56Line), Uncreate(t58Line), Uncreate(t510Line), TransformMatchingShapes(t5, t6), rate_func = smooth)
        self.wait(1)
        
        t7 = MathTex(r"2^3", color = GREY, substrings_to_isolate=[r"2"])
        t7.set_color_by_tex(r"2", RED)
        
        t8 = MathTex(r"2^{6-3}", color = GREY, substrings_to_isolate=[r"2"])
        t8.set_color_by_tex(r"2", RED)
        
        self.play(TransformMatchingShapes(t6, t7), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t7, t8), rate_func = smooth)
        self.wait(1)
        # Final rule
        t9 = MathTex(r"a^m \div a^n", color = GREY, substrings_to_isolate=[r"a"])
        t9.set_color_by_tex(r"a", RED)
        self.play(TransformMatchingShapes(t8, t9), rate_func = smooth)
        self.wait(1)
        
        self.play(Unwrite(t9))
        self.wait(1)
        
        
        # Denominator
        t10 = MathTex(r"2^3", color=GREY, substrings_to_isolate=[r"2"])
        t10.set_color_by_tex("2", RED)
        
        t11 = MathTex(
            "2", r"\times", "2", r"\times", "2",
            color=GREY
        )

        t11.set_color_by_tex(r"2", RED)
        
        two_indices = [i for i, m in enumerate(t11) if m.get_tex_string() == "2"]
       
        print(two_indices)
        
        self.play(TransformMatchingShapes(t10, t11), rate_func = smooth)
        self.wait(1)
        
        t110_line = cancel_line(t11[0])
        t112_line = cancel_line(t11[2])
        t114_line = cancel_line(t11[4])
        
        self.play(Create(t110_line), Create(t112_line), Create(t114_line), rate_func = smooth)
        self.wait(1)
        
        self.play(Unwrite(t11), Uncreate(t110_line), Uncreate(t112_line), Uncreate(t114_line), rate_func = smooth)
        self.wait(1)
        
        # Line
        line_length_small = 0.5
        viniculumSmall = Line(np.array([-line_length_small, 0, 0]), np.array([line_length_small, 0, 0]), color = GREY)
        
        line_length_long = 2.5
        viniculumLong = Line(np.array([-line_length_long, 0, 0]), np.array([line_length_long, 0, 0]), color = GREY)
        self.play(Create(viniculumSmall), rate_func = smooth)
        self.wait(1)
        self.play(Transform(viniculumSmall, viniculumLong), rate_func = smooth)
        self.wait(1)
        self.play(Uncreate(viniculumSmall), rate_func = smooth)
        self.wait(1)