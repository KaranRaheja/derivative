from manim import *

class CreatePowers(Scene):
    def construct(self):
        
        # VARIABLES
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        # Top Section
        t1 = MathTex(r"a^1 = a", color = GREY, substrings_to_isolate=[r"1"])
        t1.set_color_by_tex(r"1", color = RED)
        t2 = MathTex(r"a^{\frac 1 2}=?", color = GREY, substrings_to_isolate=[r"\frac 1 2"])
        t2.set_color_by_tex(r"\frac 1 2", color = RED)
        t3 = MathTex(r"a^{\frac 1 2} = \sqrt a", color = GREY, substrings_to_isolate=[r"\frac 1 2", r"\sqrt"])
        t3.set_color_by_tex(r"\frac 1 2", color = RED)
        t3.set_color_by_tex(r"\sqrt", color = RED)
        t4 = MathTex(r"a^{\frac 1 n}",r"\times", r"a^{\frac 1 n}", r"\times", r"...",r"\times",  r"a^{\frac 1 n}", r"= a", color = GREY, substrings_to_isolate=[r"\frac 1 n"])
        t4.set_color_by_tex(r"\frac 1 n", color = RED)
        t5 = MathTex(r"a^{\frac{1}{n}} = ",
            r"\sqrt",
            r"[",
            r"n",
            r"]{a}", color = GREY, substrings_to_isolate=[r"\frac{1}{n}"])
        t5[3].set_color(RED)
        t5[4].set_color(RED) 
        t5.set_color_by_tex(r"\frac{1}{n}", color= RED)
        
        
        
        # Animation 
        self.play(Write(t1), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t1, t2), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t2, t3), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t3, t4), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t4, t5), rate_func = smooth)
        self.wait(1)      
        self.play(Unwrite(t5), rate_func = smooth)
        
        # Bottom Section
        t6 = MathTex(r"a^{\frac 1 2}", r"\times a^{\frac 1 2}", r"= a", color =GREY, substrings_to_isolate=[r"\frac 1 2"])
        t6.set_color_by_tex(r"\frac 1 2", color = RED)
        t7 = MathTex(r"a^{\frac 1 2 + \frac 1 2} = a", color = GREY, substrings_to_isolate=[r"\frac 1 2"])
        t7.set_color_by_tex(r"\frac 1 2", color = RED)
        t8 = MathTex(r"a^1 = a", color = GREY, substrings_to_isolate=[r"1"])
        t8.set_color_by_tex(r"1", color = RED)
        
        # Animation
        self.play(Write(t6), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t6), rate_func = smooth)
        self.wait(1)
        self.play(Write(t7), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t7, t8), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t8), rate_func = smooth)
        self.wait(1)
        
        