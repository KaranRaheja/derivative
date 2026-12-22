from manim import *

class CreatePowers(Scene):
    def construct(self):
        
        # VARIABLES
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        # Easy Method        
        t1 = MathTex(r"\frac{81}{256} ^{-\frac {5}{4}} = ?", color = GREY, substrings_to_isolate=[r"-\frac {5}{4}"])
        t1.set_color_by_tex(r"-\frac {5}{4}", color = RED)
        
        t2 = MathTex(
            r"\left(\frac{81}{256}\right)",
            r"^{",
            r"\frac{1}{4}",
            r"\times",
            r"5",
            r"\times",
            r"-1",
            r"}",
            r"=",
            r"?",
            color=GREY
        )       
        t2[2].set_color(RED)   # 1/4
        t2[4].set_color(GREEN)  # 5
        t2[6].set_color(BLUE)    # -1
        
        t3 = MathTex(
            r"\left(\frac{3}{4}\right)",
            r"^{",
            r"5",
            r"\times",
            r"-1",
            r"}",
            r"=",
            r"?",
            color=GREY
        ) 
        
        t3[0].set_color(RED)
        t3[2].set_color(GREEN)
        t3[4].set_color(BLUE)
        
        t4 = MathTex(r"\frac{243}{1024}^{-1} =?", color = GREY, substrings_to_isolate=[r"\frac{243}{1024}", r"-1"])
        t4.set_color_by_tex(r"\frac{243}{1024}", color = GREEN)
        t4.set_color_by_tex(r"-1", color = BLUE)
        
        t5 = MathTex(r"\frac{1024}{243} = ?", color = GREY, substrings_to_isolate=[r"\frac{1024}{243}"])
        t5.set_color_by_tex(r"\frac{1024}{243}", color = BLUE)
        
        t6 = MathTex(r"\frac{81}{256} ^{-\frac {5}{4}} = \frac{1024}{243}", color = GREY, substrings_to_isolate=[r"\frac{1024}{243}"])
        t6.set_color_by_tex(r"\frac{1024}{243}", color = BLUE)
        
        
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
        self.play(TransformMatchingShapes(t5, t6), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t6), rate_func = smooth)
        self.wait(1)    
    
        
        
        
        # Hard Method       
        t1h = MathTex(r"\frac{81}{256} ^{-\frac {5}{4}} = ?", color = GREY, substrings_to_isolate=[r"-\frac {5}{4}"])
        t1h.set_color_by_tex(r"-\frac {5}{4}", color = RED) 
        
        t7 = MathTex(
            r"\left(\frac{81}{256}\right)",
            r"^{",
            r"-1",
            r"\times",
            r"5",
            r"\times",
            r"\frac{1}{4}",
            r"}",
            r"=",
            r"?",
            color=GREY
        )       
        t7[2].set_color(BLUE)   # 1/4
        t7[4].set_color(GREEN)  # 5
        t7[6].set_color(RED)    # -1
        
        t8 = MathTex(
            r"\left(\frac{256}{81}\right)",
            r"^{",
            r"5",
            r"\times",
            r"\frac{1}{4}",
            r"}",
            r"=",
            r"?",
            color=GREY
        ) 
        
        t8[0].set_color(BLUE)
        t8[2].set_color(GREEN)
        t8[4].set_color(RED)
        
        t9 = MathTex(r"\frac{1,099,511,627,776}{3,486,784,401}^{\frac{1}{4}} =?", color = GREY, substrings_to_isolate=[r"\frac{1,099,511,627,776}{3,486,784,401}", r"\frac{1}{4}"])
        t9.set_color_by_tex(r"\frac{1,099,511,627,776}{3,486,784,401}", color = GREEN)
        t9.set_color_by_tex(r"\frac{1}{4}", color = RED)
        
        t10 = MathTex(r"\frac{1024}{243} = ?", color = GREY, substrings_to_isolate=[r"\frac{1024}{243}"])
        t10.set_color_by_tex(r"\frac{1024}{243}", color = RED)
                
        t11 = MathTex(r"\frac{81}{256} ^{-\frac {5}{4}} = \frac{1024}{243}", color = GREY, substrings_to_isolate=[r"\frac{1024}{243}"])
        t11.set_color_by_tex(r"\frac{1024}{243}", color = RED)
        # Animation
        self.play(Write(t1h), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t1h, t7), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t7, t8), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t8, t9), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t9, t10), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t10, t11), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t11), rate_func = smooth)
        self.wait(1)    
        
        # Rules
        powerRule = MathTex(r"a^m\times a^n = a^{m+n}", color = GREY, substrings_to_isolate=[r"a"])
        powerRule.set_color_by_tex(r"a", color= RED)
        
        divRule = MathTex(r"a^m \div a^n = a^{m-n}", color = GREY, substrings_to_isolate=[r"a"])
        divRule.set_color_by_tex(r"a", color= RED)
        
        zeroRule = MathTex(r"a^0 = 1", color = GREY, substrings_to_isolate=[r"a"])
        zeroRule.set_color_by_tex(r"a", color =RED)
        
        fracRule = MathTex(
            "a",                     # 0
            r"^{\frac{1}{n}}",
            "=",
            r"\sqrt",
            r"[",
            r"n",
            r"]{a}",                     # 4,
            color=GREY
        )

        # Color only the a's
        fracRule[0].set_color(RED)
        fracRule[-2].set_color(RED)


        recipRule = MathTex(
            "a",          # 0
            r"^{-1}",
            "=",
            r"\frac{1}{",
            "a",          # 4
            "}",
            color=GREY
        )

        # Color only the a's
        recipRule[0].set_color(RED)
        recipRule[4].set_color(RED)
        
        # Animate
        self.play(Write(powerRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(powerRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(divRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(divRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(zeroRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(zeroRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(fracRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(fracRule), rate_func = smooth)
        self.wait(1)
        
        self.play(Write(recipRule), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(recipRule), rate_func = smooth)
        self.wait(1)