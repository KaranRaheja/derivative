from manim import *

class CreatePowers(Scene):
    def construct(self):
        
        # VARIABLES
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        
        # Power Rules
        multiRule = MathTex(r"a^m\times a^n = a^{m+n}", color = GREY, substrings_to_isolate=[r"a"])
        multiRule.set_color_by_tex(r"a", RED)
        
        divRule = MathTex(r"a^m \div a^n = a^{m-n}", color = GREY, substrings_to_isolate=[r"a"])
        divRule.set_color_by_tex(r"a", RED)
        
        zeroRule = MathTex(r"a^0 = 1", color = GREY, substrings_to_isolate=[r"a"])
        zeroRule.set_color_by_tex(r"a", RED)
        
        # -m?
        t1 = MathTex(r"a^m", color = GREY, substrings_to_isolate=[r"a"])
        t1.set_color_by_tex(r"a", RED)
                
        t2 = MathTex(r"a^m=a\times a \times ... \times a", color = GREY, substrings_to_isolate=[r"a"])
        t2.set_color_by_tex(r"a", RED)
        
        m= MathTex(r"m", color = GREY)
        negM = MathTex(r"-m?", color = GREY)
        
        # Intro
        self.play(Write(multiRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(multiRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(divRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(divRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(zeroRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(zeroRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(m), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(m, negM), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(negM), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(t1), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t1, t2), rate_func = smooth)
        self.wait(1)
        
        # a^3 x a^x = 1
        t3 = MathTex(r"a^3\times a^x = 1", color = GREY, substrings_to_isolate=[r"a"])
        t3.set_color_by_tex(r"a", RED)
        
        t4 = MathTex(r"a^{3+x} = 1", color = GREY, substrings_to_isolate=[r"a"])
        t4.set_color_by_tex(r"a", RED)
        
        t5 = MathTex(r"3+x=0", color = GREY)
        
        t6 = MathTex(r"x=-3", color = GREY)
        
        t7 = MathTex(r"a^{3-3} = 1", color = GREY, substrings_to_isolate=[r"a"])
        t7.set_color_by_tex(r"a", RED)
        
        t8 = MathTex(r"a^3\times a^{-3} = 1", color = GREY, substrings_to_isolate=[r"a"])
        t8.set_color_by_tex(r"a", RED)
        
        # ANIMATION HERE
        self.play(TransformMatchingShapes(t2, t3), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t3, t8), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t8), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(t4), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t4, t7), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t7), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(t5), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t5, t6), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t6), rate_func = smooth)
        self.wait(1)
        
        
        # What does it actually look like?
        t9 = MathTex(r"{a^3", r"\over", r"a^3}", r"= 1", color = GREY, substrings_to_isolate=[r"a"])
        t9.set_color_by_tex(r"a", RED)
        
        t10 = MathTex(r"a^3\times", r"{1" , r"\over", r"a^3}",r" = 1", color = GREY, substrings_to_isolate=[r"a"])
        t10.set_color_by_tex(r"a", RED)
        
        # ANIMATION HERE
        self.play(Write(t9), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t9, t10), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t10), rate_func = smooth)
        
        # Extra
        t11 = MathTex(r"a^{-m}=a\times a \times ... \times a", color = GREY, substrings_to_isolate=[r"a"])
        t11.set_color_by_tex(r"a", RED)
        self.add(t2)
        self.play(TransformMatchingShapes(t2, t11), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t11, t3), rate_func = smooth)